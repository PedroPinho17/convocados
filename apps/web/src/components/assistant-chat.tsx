"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  SPORTS,
  createGameSchema,
  formatAssistantMissingFields,
  formatEuros,
  sharePerPlayerCents,
  type CreateGameDraftAction,
  type AssistantMessageInput,
  type CreateGameInput,
  type ParsedGameDraft,
} from "@convocados/shared";
import { ApiError, askAssistant, createGame } from "@/lib/api";
import { stashAssistantDraft } from "@/lib/assistant-draft";
import { Button, Notice, cn, inputClass } from "@/components/ui";

type ChatMessage = AssistantMessageInput & { id: string };

const EXAMPLES = [
  "Como estão as minhas estatísticas este mês?",
  "Quais são os meus próximos jogos?",
  "Procura um pavilhão no Porto",
  "Marca um jogo sexta às 21h em Romariz para 10",
];

function draftToCreateInput(draft: ParsedGameDraft): CreateGameInput | null {
  const parsed = createGameSchema.safeParse({
    title: draft.title,
    location: draft.location,
    startsAt: draft.startsAt,
    slots: draft.slots,
    subs: draft.subs,
    totalPriceCents: draft.totalPriceCents,
    sport: draft.sport ?? "football",
    venueId: draft.venueId ?? null,
    groupId: draft.groupId ?? null,
  });
  return parsed.success ? parsed.data : null;
}

function formatWhen(iso: string) {
  const d = new Date(iso);
  const weekday = new Intl.DateTimeFormat("pt-PT", {
    weekday: "long",
    timeZone: "Europe/Lisbon",
  }).format(d);
  const date = d.toLocaleDateString("pt-PT", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Lisbon",
  });
  const hour = d.toLocaleTimeString("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  });
  return { weekday, date, hour };
}

function PlainText({ text }: { text: string }) {
  return (
    <span className="whitespace-pre-wrap break-words">
      {text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1")}
    </span>
  );
}

export function AssistantChat() {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftAction, setDraftAction] = useState<CreateGameDraftAction | null>(
    null,
  );
  const [creating, setCreating] = useState(false);
  const [createdGameId, setCreatedGameId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const idSeq = useRef(0);
  const nextId = (prefix: string) => {
    idSeq.current += 1;
    return `${prefix}-${idSeq.current}`;
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, draftAction, pending, error, createdGameId]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;

    setError(null);
    setDraftAction(null);
    setCreatedGameId(null);
    const userMsg: ChatMessage = {
      id: nextId("u"),
      role: "user",
      content: content.slice(0, 500),
    };
    const next = [...messages, userMsg].slice(-20);
    setMessages(next);
    setInput("");
    setPending(true);

    try {
      const res = await askAssistant({
        messages: next.map(({ role, content: c }) => ({ role, content: c })),
      });
      setMessages((prev) => [
        ...prev,
        { id: nextId("a"), role: "assistant", content: res.reply },
      ]);
      const draft = res.actions?.find((a) => a.type === "create_game_draft");
      setDraftAction(draft ?? null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login?next=%2Fassistente");
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível falar com o assistente.",
      );
    } finally {
      setPending(false);
    }
  }

  async function onConfirmDraft() {
    if (!draftAction || draftAction.type !== "create_game_draft") return;
    if (draftAction.missingFields.length > 0) return;
    const inputGame = draftToCreateInput(draftAction.payload);
    if (!inputGame) {
      setError("Faltam dados no rascunho. Usa Editar para completar.");
      return;
    }
    if (Date.parse(inputGame.startsAt) <= Date.now()) {
      setError("A data do jogo já passou. Usa Editar para escolher outra.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const game = await createGame(inputGame);
      setDraftAction(null);
      setCreatedGameId(game.id);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Não foi possível criar o jogo.",
      );
    } finally {
      setCreating(false);
    }
  }

  function onEditDraft() {
    if (!draftAction) return;
    stashAssistantDraft(draftAction.payload);
    router.push("/games");
  }

  const missing = draftAction?.missingFields ?? [];
  const canCreate = Boolean(draftAction) && missing.length === 0 && !creating;

  return (
    <div className="flex min-h-[min(70vh,640px)] flex-col gap-4">
      <div
        className="relative flex-1 overflow-y-auto rounded-2xl bg-[linear-gradient(165deg,var(--wash-cream),var(--wash-sage)_55%,var(--surface))] p-3 ring-1 ring-ink/5 sm:p-4"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-end gap-4">
            <div>
              <p className="font-display text-xl font-semibold text-ink sm:text-2xl">
                Pergunta ao Convocados
              </p>
              <p className="mt-1 max-w-md text-sm text-muted">
                Estatísticas, jogos, campos ou um rascunho de convocatória — em
                linguagem simples.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={pending}
                  onClick={() => void send(q)}
                  className="max-w-full rounded-full border border-line bg-surface/90 px-3 py-2 text-left text-sm text-ink shadow-[var(--shadow-soft)] transition hover:border-brand/40 hover:bg-brand-soft"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {messages.map((m) => (
              <li
                key={m.id}
                className={cn(
                  "max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[80%]",
                  m.role === "user"
                    ? "ml-auto bg-brand text-brand-ink"
                    : "mr-auto bg-surface text-ink shadow-[var(--shadow-soft)] ring-1 ring-ink/5",
                )}
              >
                <PlainText text={m.content} />
              </li>
            ))}
            {pending ? (
              <li className="mr-auto rounded-2xl bg-surface px-3.5 py-2.5 text-sm text-muted shadow-[var(--shadow-soft)] ring-1 ring-ink/5">
                A pensar…
              </li>
            ) : null}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>

      {createdGameId ? (
        <Notice tone="ok" role="status">
          Jogo criado.{" "}
          <Link href={`/games/${createdGameId}`} className="font-semibold underline">
            Abrir jogo
          </Link>
        </Notice>
      ) : null}

      {draftAction?.type === "create_game_draft" ? (
        <DraftCard
          action={draftAction}
          canCreate={canCreate}
          creating={creating}
          pending={pending}
          onConfirm={() => void onConfirmDraft()}
          onEdit={onEditDraft}
          onCancel={() => setDraftAction(null)}
        />
      ) : null}

      {error ? (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      ) : null}

      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <label className="flex-1 text-sm font-medium text-ink">
          <span className="sr-only">Mensagem</span>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, 500))}
            rows={2}
            maxLength={500}
            disabled={pending}
            placeholder="Escreve a tua pergunta…"
            className={cn(inputClass, "min-h-[3rem] resize-y")}
          />
        </label>
        <Button type="submit" disabled={pending || !input.trim()} className="sm:mb-0.5">
          Enviar
        </Button>
      </form>
    </div>
  );
}

function DraftCard({
  action,
  canCreate,
  creating,
  pending,
  onConfirm,
  onEdit,
  onCancel,
}: {
  action: CreateGameDraftAction;
  canCreate: boolean;
  creating: boolean;
  pending: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onCancel: () => void;
}) {
  const d = action.payload;
  const sport = d.sport ?? "football";
  const when = d.startsAt ? formatWhen(d.startsAt) : null;
  const total = d.totalPriceCents ?? 0;
  const perPerson =
    d.slots != null ? formatEuros(sharePerPlayerCents(total, d.slots)) : null;
  const venueLabel = d.venueName
    ? d.location && d.location !== d.venueName
      ? `${d.venueName} (${d.location})`
      : d.venueName
    : d.location;

  return (
    <div
      data-testid="assistant-draft-card"
      className="rounded-2xl bg-surface p-4 shadow-[var(--shadow-card)] ring-1 ring-brand/20"
    >
      <p className="font-display text-lg font-semibold">Rascunho de jogo</p>
      <dl className="mt-3 grid gap-2 text-sm">
        <Row label="Título" value={d.title} />
        <Row label="Desporto" value={SPORTS[sport].label} />
        {when ? (
          <>
            <Row label="Dia" value={`${when.weekday}, ${when.date}`} />
            <Row label="Hora" value={when.hour} />
          </>
        ) : (
          <Row label="Quando" value={null} />
        )}
        <Row label="Local" value={venueLabel} />
        <Row label="Grupo" value={d.groupName} />
        <Row label="Vagas" value={d.slots != null ? String(d.slots) : null} />
        <Row
          label="Suplentes"
          value={d.subs != null ? String(d.subs) : null}
        />
        <Row label="Custo total" value={formatEuros(total)} />
        <Row label="Custo por pessoa" value={perPerson} />
      </dl>
      {action.missingFields.length > 0 ? (
        <p className="mt-3 text-sm text-warn" role="status">
          Falta: {formatAssistantMissingFields(action.missingFields)}. Completa
          com Editar ou responde no chat.
        </p>
      ) : null}
      {action.needsVenue ? (
        <p className="mt-2 text-sm text-muted">
          Há vários campos possíveis — escolhe um em Editar.
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          data-testid="assistant-draft-create"
          onClick={onConfirm}
          disabled={!canCreate || pending}
        >
          {creating ? "A criar…" : "Criar jogo"}
        </Button>
        <Button variant="secondary" onClick={onEdit} disabled={creating}>
          Editar
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={creating}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="font-medium text-ink">{label}:</dt>
      <dd className="text-muted">{value?.trim() ? value : "—"}</dd>
    </div>
  );
}
