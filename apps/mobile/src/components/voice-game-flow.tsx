import { useState } from "react";
import { Text, View } from "react-native";
import {
  createGameSchema,
  type CreateGameDraftAction,
  type CreateGameInput,
  type ParsedGameDraft,
} from "@convocados/shared";
import { ApiError, createGame, parseGameText, transcribeAudio } from "../lib/api";
import { setPendingDraft } from "../lib/pending-draft";
import { GameDraftCard } from "./game-draft-card";
import { VoiceRecorder } from "./voice-recorder";
import { Button, Field, Muted, Notice } from "./ui";
import { usePalette } from "../lib/theme";
import { router } from "expo-router";

type Props = {
  groupId?: string | null;
  onCreate?: (input: CreateGameInput) => Promise<void>;
};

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

type Phase = "idle" | "transcribing" | "transcript" | "parsing" | "draft";

export function VoiceGameFlow({ groupId, onCreate }: Props) {
  const c = usePalette();
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [action, setAction] = useState<CreateGameDraftAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function onRecorded(uri: string) {
    setError(null);
    setPhase("transcribing");
    try {
      const { text } = await transcribeAudio(uri, "voz.m4a", "audio/m4a");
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

  function reset() {
    setPhase("idle");
    setTranscript("");
    setAction(null);
    setError(null);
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
            disabled={busy || transcript.trim().length < 10}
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
          onEdit={() => {
            setPendingDraft(action.payload);
            router.push("/games");
          }}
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
      {error ? <Notice tone="danger" text={error} /> : null}
    </View>
  );
}
