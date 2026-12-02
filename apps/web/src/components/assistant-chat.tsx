"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  CreateGameDraftAction,
  AssistantMessageInput,
} from "@convocados/shared";
import { ApiError, askAssistant, createGame, parseGameText, transcribeAudio } from "@/lib/api";
import { stashAssistantDraft } from "@/lib/assistant-draft";
import {
  GameCreatedCard,
  GameDraftCard,
  draftToCreateInput,
} from "@/components/game-draft-card";
import { VoiceRecorder } from "@/components/voice-recorder";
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

export function AssistantChat() {
  const router = useRouter();
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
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
  }, [thread, pending, error, voiceTranscript]);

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

  async function onVoiceRecorded(blob: Blob) {
    setError(null);
    setVoiceBusy(true);
    try {
      const ext = blob.type.includes("ogg")
        ? "ogg"
        : blob.type.includes("mp4") || blob.type.includes("m4a")
          ? "m4a"
          : "webm";
      const { text } = await transcribeAudio(blob, `voz.${ext}`);
      if (!text.trim()) {
        setError("Não conseguimos ouvir nada. Tenta gravar outra vez.");
        return;
      }
      setVoiceTranscript(text.trim());
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "A transcrição falhou. Tenta outra vez.",
      );
    } finally {
      setVoiceBusy(false);
    }
  }

  async function onVoiceParse() {
    const text = voiceTranscript?.trim() ?? "";
    if (text.length < 10 || voiceBusy || pending) return;
    setError(null);
    setVoiceBusy(true);
    const userMsg: TextMessage = {
      id: nextId("u"),
      kind: "text",
      role: "user",
      content: text.slice(0, 500),
    };
    setThread((prev) => [...prev.filter((t) => t.kind !== "draft"), userMsg]);
    try {
      const draft = await parseGameText({ text });
      setThread((prev) => [
        ...prev,
        {
          id: nextId("a"),
          kind: "text",
          role: "assistant",
          content: "Preparei o rascunho, confirma abaixo.",
        },
        { id: nextId("d"), kind: "draft", action: draft },
      ]);
      setVoiceTranscript(null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível analisar o áudio.",
      );
    } finally {
      setVoiceBusy(false);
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

  const busy = pending || voiceBusy || creating;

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
              Também podes criar um jogo por voz.
            </p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy}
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
                    <GameDraftCard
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
              return (
                <li key={item.id} className="mr-auto w-full max-w-[min(100%,28rem)]">
                  <GameCreatedCard
                    gameId={item.gameId}
                    title={item.title}
                    startsAt={item.startsAt}
                  />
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

      {voiceTranscript !== null ? (
        <div className="flex flex-col gap-2 border-t border-ink/5 px-3 py-3 sm:px-4">
          <label className="text-sm font-medium text-ink">
            Transcrição
            <textarea
              data-testid="voice-transcript"
              value={voiceTranscript}
              onChange={(e) => setVoiceTranscript(e.target.value.slice(0, 4000))}
              disabled={voiceBusy}
              rows={3}
              className={cn(inputClass, "mt-1.5 min-h-[3rem] resize-y")}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              data-testid="voice-parse"
              disabled={voiceBusy || voiceTranscript.trim().length < 10}
              onClick={() => void onVoiceParse()}
            >
              {voiceBusy ? "A analisar…" : "Criar rascunho"}
            </Button>
            <Button
              variant="ghost"
              disabled={voiceBusy}
              onClick={() => setVoiceTranscript(null)}
            >
              Cancelar
            </Button>
          </div>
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
            disabled={busy}
            placeholder="Escreve a tua pergunta…"
            className={cn(inputClass, "min-h-[3rem] resize-y")}
          />
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:mb-0.5">
          {voiceBusy && voiceTranscript === null ? (
            <span className="text-sm text-muted" role="status">
              A transcrever…
            </span>
          ) : (
            <VoiceRecorder
              disabled={busy}
              onRecorded={(b) => void onVoiceRecorded(b)}
              onError={setError}
            />
          )}
          <Button type="submit" disabled={busy || !input.trim()}>
            {pending ? "A enviar…" : "Enviar"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function PlainText({ text }: { text: string }) {
  return (
    <span className="whitespace-pre-wrap break-words">
      {text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1")}
    </span>
  );
}
