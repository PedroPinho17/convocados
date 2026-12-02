"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CreateGameDraftAction, CreateGameInput, ParsedGameDraft } from "@convocados/shared";
import { ApiError, createGame } from "@/lib/api";
import { stashAssistantDraft } from "@/lib/assistant-draft";
import { MIN_TRANSCRIPT, draftFromTranscript, transcribeRecording } from "@/lib/voice-draft";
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
  /** gameId só quando o jogo foi criado aqui (sem onCreate). */
  onCreated?: (gameId?: string) => void;
  /**
   * Editar o rascunho no formulário do próprio ecrã. Sem isto, guarda o rascunho
   * e abre /games (o formulário de lá lê-o ao abrir).
   */
  onEdit?: (draft: ParsedGameDraft) => void;
};

type Phase = "idle" | "transcribing" | "transcript" | "parsing" | "draft" | "done";

/**
 * Gravar → transcrever → editar texto → parse-game → cartão de rascunho → criar.
 */
export function VoiceGameFlow({ groupId, onCreate, onCreated, onEdit }: Props) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [action, setAction] = useState<CreateGameDraftAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{
    gameId: string;
    title: string;
    startsAt: string;
  } | null>(null);

  async function onRecorded(blob: Blob) {
    setError(null);
    setPhase("transcribing");
    const result = await transcribeRecording(blob);
    if (!result.ok) {
      setError(result.error);
      // Se já havia texto (gravou outra vez), não se perde.
      setPhase(transcript ? "transcript" : "idle");
      return;
    }
    setTranscript(result.text);
    setNotice(result.notice);
    setPhase("transcript");
  }

  async function onParse() {
    setError(null);
    setPhase("parsing");
    const result = await draftFromTranscript(transcript, groupId);
    if (!result.ok) {
      setPhase("transcript");
      setError(result.error);
      return;
    }
    setAction(result.action);
    setNotice(result.notice);
    setPhase("draft");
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
        onCreated?.();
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

  function edit() {
    if (!action) return;
    if (onEdit) {
      onEdit(action.payload);
      reset();
      return;
    }
    stashAssistantDraft(action.payload);
    router.push("/games");
  }

  function reset() {
    setPhase("idle");
    setTranscript("");
    setAction(null);
    setCreated(null);
    setError(null);
    setNotice(null);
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
              disabled={busy || transcript.trim().length < MIN_TRANSCRIPT}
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
          onEdit={edit}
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

      {notice && (phase === "transcript" || phase === "draft") ? (
        <p className="text-xs text-muted" data-testid="voice-remaining">
          {notice}
        </p>
      ) : null}

      {error ? (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      ) : null}
    </div>
  );
}
