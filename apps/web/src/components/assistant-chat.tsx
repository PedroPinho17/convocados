"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  SPORTS,
  createGameSchema,
  type AssistantAction,
  type AssistantMessageInput,
  type CreateGameInput,
  type ParsedGameDraft,
} from "@convocados/shared";
import { ApiError, askAssistant, createGame } from "@/lib/api";
import { Button, Notice, cn, inputClass } from "@/components/ui";

type ChatMessage = AssistantMessageInput & { id: string };

const EXAMPLES = [
  "Como estão as minhas estatísticas este mês?",
  "Quais são os meus próximos jogos?",
  "Procura um pavilhão no Porto",
  "Cria um jogo para quinta às 21h no pavilhão, somos 10, 30€",
];

function draftToCreateInput(draft: ParsedGameDraft): CreateGameInput | null {
  const sport = draft.sport ?? "football";
  const parsed = createGameSchema.safeParse({
    title: draft.title,
    location: draft.location,
    startsAt: draft.startsAt,
    slots: draft.slots ?? SPORTS[sport].slots,
    subs: draft.subs ?? SPORTS[sport].subs,
    totalPriceCents: draft.totalPriceCents ?? 3000,
    sport,
    venueId: draft.venueId ?? null,
  });
  return parsed.success ? parsed.data : null;
}

function formatDraftSummary(draft: ParsedGameDraft): string[] {
  const lines: string[] = [];
  if (draft.title) lines.push(`Título: ${draft.title}`);
  if (draft.location) lines.push(`Local: ${draft.location}`);
  if (draft.startsAt) {
    lines.push(
      `Quando: ${new Date(draft.startsAt).toLocaleString("pt-PT", {
        dateStyle: "medium",
        timeStyle: "short",
      })}`,
    );
  }
  if (draft.slots != null) lines.push(`Vagas: ${draft.slots}`);
  if (draft.totalPriceCents != null) {
    lines.push(`Preço: ${(draft.totalPriceCents / 100).toFixed(2)} €`);
  }
  if (draft.sport) lines.push(`Desporto: ${SPORTS[draft.sport].label}`);
  if (draft.notes) lines.push(`Notas: ${draft.notes}`);
  return lines;
}

export function AssistantChat() {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftAction, setDraftAction] = useState<AssistantAction | null>(null);
  const [creating, setCreating] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const idSeq = useRef(0);
  const nextId = (prefix: string) => {
    idSeq.current += 1;
    return `${prefix}-${idSeq.current}`;
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, draftAction, pending, error]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;

    setError(null);
    setDraftAction(null);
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
    const inputGame = draftToCreateInput(draftAction.payload);
    if (!inputGame) {
      setError(
        "Faltam dados no rascunho. Completa o formulário em Jogos ou pede outro rascunho.",
      );
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const game = await createGame(inputGame);
      setDraftAction(null);
      router.push(`/games/${game.id}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Não foi possível criar o jogo.",
      );
    } finally {
      setCreating(false);
    }
  }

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
                {m.content}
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

      {draftAction?.type === "create_game_draft" ? (
        <div className="rounded-2xl bg-surface p-4 shadow-[var(--shadow-card)] ring-1 ring-brand/20">
          <p className="font-display text-lg font-semibold">Rascunho de jogo</p>
          <ul className="mt-2 space-y-1 text-sm text-muted">
            {formatDraftSummary(draftAction.payload).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              onClick={() => void onConfirmDraft()}
              disabled={creating || pending}
            >
              {creating ? "A criar…" : "Criar jogo"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setDraftAction(null)}
              disabled={creating}
            >
              Cancelar
            </Button>
          </div>
        </div>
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
