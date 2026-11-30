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

type TextMessage = AssistantMessageInput & { id: string; kind: "text" };

type DraftMessage = {
  id: string;
  kind: "draft";
  action: CreateGameDraftAction;
};

type SuccessMessage = {
  id: string;
  kind: "success";
  gameId: string;
  title: string;
  startsAt: string;
};

type ThreadItem = TextMessage | DraftMessage | SuccessMessage;

const EXAMPLES = [
  "Quantos jogos fiz este mês?",
  "Quem falta pagar no próximo jogo?",
  "Marca um jogo sexta às 21h",
  "Campos perto de Romariz",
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
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const idSeq = useRef(0);
  const nextId = (prefix: string) => {
    idSeq.current += 1;
    return `${prefix}-${idSeq.current}`;
  };

  const started = thread.length > 0;
  const activeDraft = [...thread]
    .reverse()
    .find((t): t is DraftMessage => t.kind === "draft");

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [thread, pending, error]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;

    setError(null);
    const userMsg: TextMessage = {
      id: nextId("u"),
      kind: "text",
      role: "user",
      content: content.slice(0, 500),
    };
    const withoutDraft = thread.filter((t) => t.kind !== "draft");
    const nextThread = [...withoutDraft, userMsg].slice(-40);
    setThread(nextThread);
    setInput("");
    setPending(true);

    const history = nextThread
      .filter((t): t is TextMessage => t.kind === "text")
      .map(({ role, content: c }) => ({ role, content: c }))
      .slice(-20);

    try {
      const res = await askAssistant({ messages: history });
      const items: ThreadItem[] = [
        {
          id: nextId("a"),
          kind: "text",
          role: "assistant",
          content: res.reply,
        },
      ];
      const draft = res.actions?.find((a) => a.type === "create_game_draft");
      if (draft) {
        items.push({ id: nextId("d"), kind: "draft", action: draft });
      }
      setThread((prev) => [...prev, ...items]);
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

  function updateDraft(
    draftId: string,
    mutate: (action: CreateGameDraftAction) => CreateGameDraftAction,
  ) {
    setThread((prev) =>
      prev.map((t) =>
        t.kind === "draft" && t.id === draftId
          ? { ...t, action: mutate(t.action) }
          : t,
      ),
    );
  }

  async function onConfirmDraft(draftId: string, action: CreateGameDraftAction) {
    if (action.missingFields.length > 0) return;
    const inputGame = draftToCreateInput(action.payload);
    if (!inputGame) {
      setError("Faltam dados no rascunho. Usa Editar para completar.");
      return;
    }
    const startsMs = Date.parse(inputGame.startsAt);
    const nowMs = Date.parse(new Date().toISOString());
    if (startsMs <= nowMs) {
      setError("A data do jogo já passou. Usa Editar para escolher outra.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const game = await createGame(inputGame);
      setThread((prev) =>
        prev.map((t) =>
          t.kind === "draft" && t.id === draftId
            ? {
                id: nextId("s"),
                kind: "success" as const,
                gameId: game.id,
                title: game.title,
                startsAt: game.startsAt,
              }
            : t,
        ),
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Não foi possível criar o jogo.",
      );
    } finally {
      setCreating(false);
    }
  }

  function onEditDraft(action: CreateGameDraftAction) {
    stashAssistantDraft(action.payload);
    router.push("/games");
  }

  function onCancelDraft(draftId: string) {
    setThread((prev) => prev.filter((t) => !(t.kind === "draft" && t.id === draftId)));
  }

  const canCreate =
    Boolean(activeDraft) &&
    (activeDraft?.action.missingFields.length ?? 1) === 0 &&
    !creating;

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl bg-[linear-gradient(165deg,var(--wash-cream),var(--wash-sage)_55%,var(--surface))] ring-1 ring-ink/5">
      <div
        className={cn(
          "overflow-y-auto p-3 sm:p-4",
          started ? "max-h-[60vh]" : "min-h-[12rem]",
        )}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
      >
        {!started ? (
          <div className="flex flex-col gap-4 py-2">
            <p className="max-w-md text-sm text-muted">
              Estatísticas, jogos, campos ou um rascunho — em linguagem simples.
            </p>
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
            {thread.map((item) => {
              if (item.kind === "text") {
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[80%]",
                      item.role === "user"
                        ? "ml-auto bg-brand text-brand-ink"
                        : "mr-auto bg-surface text-ink shadow-[var(--shadow-soft)] ring-1 ring-ink/5",
                    )}
                  >
                    <PlainText text={item.content} />
                  </li>
                );
              }
              if (item.kind === "draft") {
                return (
                  <li key={item.id} className="mr-auto w-full max-w-[min(100%,28rem)]">
                    <DraftCard
                      action={item.action}
                      canCreate={canCreate && activeDraft?.id === item.id}
                      creating={creating}
                      pending={pending}
                      onConfirm={() => void onConfirmDraft(item.id, item.action)}
                      onEdit={() => onEditDraft(item.action)}
                      onCancel={() => onCancelDraft(item.id)}
                      onPickVenue={(venueId, venueName) =>
                        updateDraft(item.id, (a) => ({
                          ...a,
                          needsVenue: false,
                          venueOptions: undefined,
                          payload: {
                            ...a.payload,
                            venueId,
                            venueName,
                            location: a.payload.location || venueName,
                          },
                        }))
                      }
                    />
                  </li>
                );
              }
              const when = formatWhen(item.startsAt);
              return (
                <li
                  key={item.id}
                  className="mr-auto w-full max-w-[min(100%,28rem)] rounded-2xl bg-surface p-4 text-sm shadow-[var(--shadow-soft)] ring-1 ring-brand/20"
                  data-testid="assistant-success-card"
                >
                  <p className="font-display text-base font-semibold">Jogo criado</p>
                  <p className="mt-1 font-medium text-ink">{item.title}</p>
                  <p className="text-muted">
                    {when.weekday}, {when.date} · {when.hour}
                  </p>
                  <Link
                    href={`/games/${item.gameId}`}
                    className="mt-3 inline-block font-semibold text-brand-strong underline"
                  >
                    Abrir jogo
                  </Link>
                </li>
              );
            })}
            {pending ? (
              <li className="mr-auto rounded-2xl bg-surface px-3.5 py-2.5 text-sm text-muted shadow-[var(--shadow-soft)] ring-1 ring-ink/5">
                <span className="inline-flex items-center gap-1.5" aria-label="A pensar">
                  <span className="size-1.5 animate-pulse rounded-full bg-muted" />
                  <span
                    className="size-1.5 animate-pulse rounded-full bg-muted"
                    style={{ animationDelay: "120ms" }}
                  />
                  <span
                    className="size-1.5 animate-pulse rounded-full bg-muted"
                    style={{ animationDelay: "240ms" }}
                  />
                  <span className="ml-1">A pensar…</span>
                </span>
              </li>
            ) : null}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>

      {error ? (
        <div className="px-3 pb-2 sm:px-4">
          <Notice tone="danger" role="alert">
            {error}
          </Notice>
        </div>
      ) : null}

      <form
        className="sticky bottom-0 flex flex-col gap-2 border-t border-ink/5 bg-surface/95 p-3 backdrop-blur sm:flex-row sm:items-end sm:p-4"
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
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            rows={2}
            maxLength={500}
            disabled={pending}
            placeholder="Escreve a tua pergunta…"
            className={cn(inputClass, "min-h-[3rem] resize-y")}
          />
        </label>
        <Button type="submit" disabled={pending || !input.trim()} className="sm:mb-0.5">
          {pending ? "A enviar…" : "Enviar"}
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
  onPickVenue,
}: {
  action: CreateGameDraftAction;
  canCreate: boolean;
  creating: boolean;
  pending: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onCancel: () => void;
  onPickVenue?: (venueId: string, venueName: string) => void;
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
  const venueOptions = action.venueOptions ?? [];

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
      {action.needsVenue && venueOptions.length > 0 && onPickVenue ? (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-sm text-muted">Escolhe o campo:</p>
          <div className="flex flex-wrap gap-2">
            {venueOptions.slice(0, 3).map((v) => (
              <Button
                key={v.id}
                type="button"
                variant="secondary"
                disabled={creating || pending}
                onClick={() => onPickVenue(v.id, v.name)}
              >
                {v.city ? `${v.name} · ${v.city}` : v.name}
              </Button>
            ))}
          </div>
        </div>
      ) : action.needsVenue ? (
        <p className="mt-2 text-sm text-muted">
          Há vários campos possíveis — escolhe um em Editar.
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          data-testid="assistant-draft-create"
          onClick={onConfirm}
          disabled={!canCreate || pending || Boolean(action.needsVenue)}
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
