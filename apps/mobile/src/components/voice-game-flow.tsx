import { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import type { CreateGameDraftAction, CreateGameInput, ParsedGameDraft } from "@convocados/shared";
import { ApiError, createGame } from "../lib/api";
import { setPendingDraft } from "../lib/pending-draft";
import { MIN_TRANSCRIPT, draftFromTranscript, transcribeRecording } from "../lib/voice-draft";
import { GameDraftCard, draftToCreateInput } from "./game-draft-card";
import { VoiceRecorder } from "./voice-recorder";
import { Button, Field, Muted, Notice } from "./ui";
import { usePalette } from "../lib/theme";

type Props = {
  groupId?: string | null;
  onCreate?: (input: CreateGameInput) => Promise<void>;
  /**
   * Editar o rascunho no formulário do próprio ecrã. Sem isto, guarda o rascunho
   * e abre /games (o ecrã de lá lê-o ao ganhar foco).
   */
  onEdit?: (draft: ParsedGameDraft) => void;
};

type Phase = "idle" | "transcribing" | "transcript" | "parsing" | "draft";

export function VoiceGameFlow({ groupId, onCreate, onEdit }: Props) {
  const c = usePalette();
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [action, setAction] = useState<CreateGameDraftAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function onRecorded(uri: string) {
    setError(null);
    setPhase("transcribing");
    const result = await transcribeRecording(uri);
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

  async function onConfirm() {
    if (!action || action.missingFields.length > 0) return;
    const input = draftToCreateInput(action.payload);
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
      if (onCreate) await onCreate(input);
      else await createGame(input);
      reset();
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
    setPendingDraft(action.payload);
    router.push("/games");
  }

  function reset() {
    setPhase("idle");
    setTranscript("");
    setAction(null);
    setError(null);
    setNotice(null);
  }

  const busy = phase === "transcribing" || phase === "parsing" || creating;

  return (
    <View style={{ gap: 12 }}>
      <Muted>Diz o dia, a hora, o local e as vagas — preparamos o rascunho.</Muted>
      {phase === "idle" || phase === "transcript" ? (
        <VoiceRecorder
          disabled={busy}
          onRecorded={(uri) => void onRecorded(uri)}
          onError={setError}
        />
      ) : null}
      {phase === "transcribing" ? (
        <Text style={{ color: c.muted }}>A transcrever…</Text>
      ) : null}
      {phase === "transcript" || phase === "parsing" ? (
        <View style={{ gap: 10 }}>
          <Field
            label="Transcrição"
            multiline
            value={transcript}
            onChangeText={(t) => setTranscript(t.slice(0, 4000))}
            editable={!busy}
          />
          <Button
            label={phase === "parsing" ? "A analisar…" : "Criar rascunho"}
            onPress={() => void onParse()}
            loading={phase === "parsing"}
            disabled={busy || transcript.trim().length < MIN_TRANSCRIPT}
          />
          <Button label="Recomeçar" variant="ghost" onPress={reset} disabled={busy} />
        </View>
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
            setAction((prev) =>
              prev
                ? {
                    ...prev,
                    needsVenue: false,
                    venueOptions: undefined,
                    payload: {
                      ...prev.payload,
                      venueId,
                      venueName,
                      location: prev.payload.location || venueName,
                    },
                  }
                : prev,
            )
          }
        />
      ) : null}
      {notice && (phase === "transcript" || phase === "draft") ? (
        <Text style={{ color: c.muted, fontSize: 12 }}>{notice}</Text>
      ) : null}
      {error ? <Notice tone="danger" text={error} /> : null}
    </View>
  );
}
