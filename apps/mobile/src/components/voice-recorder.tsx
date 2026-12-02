import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { Button } from "./ui";
import { usePalette } from "../lib/theme";

const MAX_MS = 60_000;

type Props = {
  disabled?: boolean;
  onRecorded: (uri: string) => void;
  onError: (message: string) => void;
};

function formatTimer(ms: number) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function VoiceRecorder({ disabled, onRecorded, onError }: Props) {
  const c = usePalette();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);
  const maxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: true,
    });
    return () => {
      if (maxTimer.current) clearTimeout(maxTimer.current);
      if (tick.current) clearInterval(tick.current);
    };
  }, []);

  async function start() {
    if (disabled || state.isRecording) return;
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      onError(
        "Sem permissão para o microfone. Ativa-a nas definições do telemóvel.",
      );
      return;
    }
    try {
      await recorder.prepareToRecordAsync();
      recorder.record();
      startedAt.current = Date.now();
      setElapsed(0);
      tick.current = setInterval(() => {
        setElapsed(Date.now() - startedAt.current);
      }, 200);
      maxTimer.current = setTimeout(() => {
        void stop();
      }, MAX_MS);
    } catch {
      onError("Não foi possível aceder ao microfone.");
    }
  }

  async function stop() {
    if (maxTimer.current) clearTimeout(maxTimer.current);
    if (tick.current) clearInterval(tick.current);
    maxTimer.current = null;
    tick.current = null;
    setElapsed(0);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) {
        onError("A gravação ficou vazia. Tenta outra vez.");
        return;
      }
      onRecorded(uri);
    } catch {
      onError("Não foi possível terminar a gravação.");
    }
  }

  async function cancel() {
    if (maxTimer.current) clearTimeout(maxTimer.current);
    if (tick.current) clearInterval(tick.current);
    maxTimer.current = null;
    tick.current = null;
    setElapsed(0);
    try {
      if (state.isRecording) await recorder.stop();
    } catch {
      /* ignore */
    }
  }

  if (!state.isRecording) {
    return (
      <Button
        label="Gravar"
        variant="secondary"
        onPress={() => void start()}
        disabled={disabled}
      />
    );
  }

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      <Text style={{ color: c.danger, fontWeight: "700" }}>
        ● {formatTimer(elapsed || state.durationMillis)}
      </Text>
      <Button label="Parar" onPress={() => void stop()} />
      <Button label="Cancelar" variant="ghost" onPress={() => void cancel()} />
    </View>
  );
}
