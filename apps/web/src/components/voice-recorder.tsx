"use client";

import { useEffect, useRef, useState } from "react";
import { Button, cn } from "@/components/ui";

const MAX_MS = 60_000;

type Props = {
  disabled?: boolean;
  onRecorded: (blob: Blob) => void;
  onError: (message: string) => void;
};

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t));
}

function formatTimer(ms: number) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Gravação com MediaRecorder: gravar / parar / cancelar + cronómetro.
 */
export function VoiceRecorder({ disabled, onRecorded, onError }: Props) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAt = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearTimers() {
    if (timerRef.current) clearInterval(timerRef.current);
    if (maxTimerRef.current) clearTimeout(maxTimerRef.current);
    timerRef.current = null;
    maxTimerRef.current = null;
  }

  function stopTracks() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  useEffect(() => () => {
    clearTimers();
    try {
      mediaRef.current?.stop();
    } catch {
      /* ignore */
    }
    stopTracks();
  }, []);

  async function start() {
    if (recording || disabled) return;
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      onError("O teu browser não permite gravar áudio.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickMime();
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        clearTimers();
        setRecording(false);
        setElapsed(0);
        stopTracks();
        const type = recorder.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        mediaRef.current = null;
        if (blob.size < 200) {
          onError("A gravação ficou vazia. Tenta outra vez.");
          return;
        }
        onRecorded(blob);
      };
      mediaRef.current = recorder;
      recorder.start(250);
      startedAt.current = Date.now();
      setRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => {
        setElapsed(Date.now() - startedAt.current);
      }, 200);
      maxTimerRef.current = setTimeout(() => {
        if (mediaRef.current?.state === "recording") mediaRef.current.stop();
      }, MAX_MS);
    } catch (err) {
      stopTracks();
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        onError("Sem permissão para o microfone. Ativa-a nas definições do browser.");
      } else {
        onError("Não foi possível aceder ao microfone.");
      }
    }
  }

  function stop() {
    if (mediaRef.current?.state === "recording") mediaRef.current.stop();
  }

  function cancel() {
    const rec = mediaRef.current;
    if (!rec) return;
    rec.ondataavailable = null;
    rec.onstop = () => {
      clearTimers();
      setRecording(false);
      setElapsed(0);
      stopTracks();
      chunksRef.current = [];
      mediaRef.current = null;
    };
    try {
      rec.stop();
    } catch {
      clearTimers();
      setRecording(false);
      stopTracks();
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!recording ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => void start()}
          aria-label="Gravar por voz"
          data-testid="voice-record"
          className="gap-1.5"
        >
          <MicIcon className="size-4" />
          Gravar
        </Button>
      ) : (
        <>
          <span
            className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-3 py-1.5 text-sm font-semibold text-danger"
            data-testid="voice-timer"
            role="status"
          >
            <span className="size-2 animate-pulse rounded-full bg-danger" />
            {formatTimer(elapsed)}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={stop}
            data-testid="voice-stop"
          >
            Parar
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={cancel}
            data-testid="voice-cancel"
          >
            Cancelar
          </Button>
        </>
      )}
    </div>
  );
}

function MicIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(className)}
      aria-hidden
    >
      <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
      <line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  );
}
