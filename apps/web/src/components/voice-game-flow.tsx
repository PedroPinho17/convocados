"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CreateGameDraftAction, CreateGameInput } from "@convocados/shared";
import { ApiError, createGame, parseGameText, transcribeAudio } from "@/lib/api";
import { stashAssistantDraft } from "@/lib/assistant-draft";
import {
  GameCreatedCard,
  GameDraftCard,
  draftToCreateInput,
} from "@/components/game-draft-card";
import { VoiceRecorder } from "@/components/voice-recorder";
import { Button, Notice, cn, inputClass, labelClass } from "@/components/ui";

type Props = {
  /** Grupo já escolhido (página do grupo / novo jogo no grupo). */
  groupId?: string | null;
  /** Usa o fluxo de criação do ecrã (ex.: refrescar a lista). */
  onCreate?: (input: CreateGameInput) => Promise<void>;
  onCreated?: (gameId: string) => void;
};

type Phase = "idle" | "transcribing" | "transcript" | "parsing" | "draft" | "done";

/**
 * Gravar → transcrever → editar texto → parse-game → cartão de rascunho → criar.
 */
export function VoiceGameFlow({ groupId, onCreate, onCreated }: Props) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [action, setAction] = useState<CreateGameDraftAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{
    gameId: string;
    title: string;
    startsAt: string;
  } | null>(null);

  async function onRecorded(blob: Blob) {
    setError(null);
    setPhase("transcribing");
    try {
      const ext = blob.type.includes("ogg")
        ? "ogg"
        : blob.type.includes("mp4") || blob.type.includes("m4a")
          ? "m4a"
          : "webm";
      const { text } = await transcribeAudio(blob, `voz.${ext}`);
      if (!text.trim()) {
        setError("Não conseguimos ouvir nada. Tenta gravar outra vez.");
        setPhase("idle");
        return;
      }
      setTranscript(text.trim());
      setPhase("transcript");
    } catch (err) {
      setPhase("idle");
      setError(
        err instanceof ApiError
          ? err.message
          : "A transcrição falhou. Tenta outra vez.",
      );
    }
  }

  async function onParse() {
    const text = transcript.trim();
    if (text.length < 10) {
      setError("Escreve pelo menos 10 caracteres (ou grava outra vez).");
      return;
    }
    setError(null);
    setPhase("parsing");
    try {
      const draft = await parseGameText({
        text,
        ...(groupId ? { groupId } : {}),
      });
      setAction(draft);
      setPhase("draft");
    } catch (err) {
      setPhase("transcript");
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível analisar o texto.",
      );
    }
  }

  function updateAction(
    mutate: (a: CreateGameDraftAction) => CreateGameDraftAction,
  ) {
    setAction((prev) => (prev ? mutate(prev) : prev));
  }

  async function onConfirm() {
    if (!action || action.missingFields.length > 0) return;
    const input: CreateGameInput | null = draftToCreateInput(action.payload);
    if (!input) {
      setError("Faltam dados no rascunho. Usa Editar para completar.");
      return;
    }
    if (Date.parse(input.startsAt) <= Date.now()) {
      setError("A data do jogo já passou. Usa Editar para escolher outra.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      if (onCreate) {
        await onCreate(input);
        reset();
        onCreated?.("");
      } else {
        const game = await createGame(input);
        setCreated({
          gameId: game.id,
          title: game.title,
          startsAt: game.startsAt,
        });
        setPhase("done");
        onCreated?.(game.id);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Não foi possível criar o jogo.",
      );
    } finally {
      setCreating(false);
    }
  }

  function onEdit() {
    if (!action) return;
    stashAssistantDraft(action.payload);
    router.push("/games");
  }

  function reset() {
    setPhase("idle");
    setTranscript("");
    setAction(null);
    setCreated(null);
    setError(null);
  }

  const busy = phase === "transcribing" || phase === "parsing" || creating;

  return (
    <div className="flex flex-col gap-3" data-testid="voice-game-flow">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          Diz o dia, a hora, o local e as vagas — preparamos o rascunho.
        </p>
        {phase === "idle" || phase === "transcript" ? (
          <VoiceRecorder
            disabled={busy}
            onRecorded={(b) => void onRecorded(b)}
            onError={setError}
          />
        ) : null}
      </div>

      {phase === "transcribing" ? (
        <p className="text-sm text-muted" role="status">
          A transcrever…
        </p>
      ) : null}

      {phase === "transcript" || phase === "parsing" ? (
        <div className="flex flex-col gap-2">
          <label className={labelClass}>
            Transcrição
            <textarea
              data-testid="voice-transcript"
              className={cn(inputClass, "min-h-24 resize-y")}
              value={transcript}
              disabled={busy}
              onChange={(e) => setTranscript(e.target.value.slice(0, 4000))}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              data-testid="voice-parse"
              disabled={busy || transcript.trim().length < 10}
              onClick={() => void onParse()}
            >
              {phase === "parsing" ? "A analisar…" : "Criar rascunho"}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={reset}>
              Recomeçar
            </Button>
          </div>
        </div>
      ) : null}

      {phase === "draft" && action ? (
        <GameDraftCard
          action={action}
          canCreate={action.missingFields.length === 0 && !creating}
          creating={creating}
          pending={busy}
          onConfirm={() => void onConfirm()}
          onEdit={onEdit}
          onCancel={reset}
          onPickVenue={(venueId, venueName) =>
            updateAction((a) => ({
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
      ) : null}

      {phase === "done" && created ? (
        <div className="flex flex-col gap-3">
          <GameCreatedCard {...created} />
          <Button variant="secondary" size="sm" onClick={reset}>
            Novo por voz
          </Button>
        </div>
      ) : null}

      {error ? (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      ) : null}
    </div>
  );
}
