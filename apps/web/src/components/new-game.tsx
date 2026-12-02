"use client";

import { useState } from "react";
import {
  aiRemainingText,
  type CreateGameInput,
  type GroupDto,
  type ParsedGameDraft,
} from "@convocados/shared";
import { ApiError, parseGameText } from "@/lib/api";
import { GameForm } from "@/components/game-form";
import { VoiceGameFlow } from "@/components/voice-game-flow";
import { Button, Notice, cn, inputClass, labelClass } from "@/components/ui";

type Mode = "manual" | "paste" | "voice";

type Props = {
  onCreate: (input: CreateGameInput) => Promise<void>;
  /** Grupos onde posso criar jogos. */
  groups?: GroupDto[];
  /** Grupo já escolhido (página do grupo). */
  groupId?: string | null;
  /** Rascunho vindo do assistente (Editar). */
  initialDraft?: ParsedGameDraft | null;
};

/**
 * Criar um jogo: formulário, colar mensagem, ou por voz.
 */
export function NewGame({ onCreate, groups, groupId, initialDraft }: Props) {
  const [mode, setMode] = useState<Mode>("manual");
  const [paste, setPaste] = useState("");
  const [draft, setDraft] = useState<ParsedGameDraft | null>(initialDraft ?? null);
  const [formKey, setFormKey] = useState(0);
  const [aiPending, setAiPending] = useState(false);
  const [aiInfo, setAiInfo] = useState<{ tone: "ok" | "warn"; text: string } | null>(
    initialDraft
      ? { tone: "ok", text: "Rascunho do assistente: revê e cria o jogo." }
      : null,
  );
  const [error, setError] = useState<string | null>(null);

  /** Rascunho da IA (colar, ou voz → Editar) → formulário à mão, para rever. */
  function openInForm(next: ParsedGameDraft, info: { tone: "ok" | "warn"; text: string }) {
    setDraft(next);
    setFormKey((k) => k + 1);
    setMode("manual");
    setAiInfo(info);
  }

  async function onParse() {
    setAiInfo(null);
    setError(null);
    setAiPending(true);
    try {
      const { action, remainingToday } = await parseGameText({
        text: paste,
        ...(groupId ? { groupId } : {}),
      });
      const complete = action.missingFields.length === 0;
      const base = complete
        ? "A IA preencheu o formulário: revê e carrega em Criar jogo."
        : "A IA não conseguiu ler tudo: completa o formulário.";
      const left = aiRemainingText(remainingToday);
      openInForm(action.payload, {
        tone: complete ? "ok" : "warn",
        text: left ? `${base} ${left}` : base,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao analisar a mensagem.");
    } finally {
      setAiPending(false);
    }
  }

  async function create(input: CreateGameInput) {
    await onCreate(input);
    setDraft(null);
    setPaste("");
    setAiInfo(null);
    setFormKey((k) => k + 1);
  }

  const tab = (value: Mode, label: string) => (
    <button
      type="button"
      role="tab"
      id={`new-game-tab-${value}`}
      aria-selected={mode === value}
      aria-controls={`new-game-panel-${value}`}
      onClick={() => setMode(value)}
      className={cn(
        "min-h-10 flex-1 rounded-full px-3 text-sm font-semibold transition",
        mode === value
          ? "bg-surface text-brand-strong shadow-[var(--shadow-soft)] ring-1 ring-brand/30"
          : "text-muted hover:text-ink",
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label="Como queres criar o jogo"
        className="flex gap-1 rounded-xl bg-surface-2 p-1 ring-1 ring-line"
      >
        {tab("manual", "À mão")}
        {tab("paste", "Colar")}
        {tab("voice", "Por voz")}
      </div>

      {mode === "paste" ? (
        <div
          role="tabpanel"
          id="new-game-panel-paste"
          aria-labelledby="new-game-tab-paste"
          className="flex flex-col gap-3"
        >
          <label className={labelClass}>
            Mensagem do grupo
            <textarea
              className={cn(inputClass, "min-h-32 resize-y")}
              placeholder="Ex.: Jogo quinta 21h no Romariz, 10 jogadores, campo 30€"
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
            />
          </label>
          <p className="text-sm text-muted">
            Cola a mensagem do WhatsApp ou SMS. A IA lê o dia, a hora, o local, as vagas e o preço, e
            preenche o formulário para reveres.
          </p>
          {error ? (
            <Notice tone="danger" role="alert">
              {error}
            </Notice>
          ) : null}
          <Button disabled={aiPending || paste.trim().length < 10} onClick={() => void onParse()}>
            {aiPending ? "A analisar…" : "Preencher com IA"}
          </Button>
        </div>
      ) : mode === "voice" ? (
        <div
          role="tabpanel"
          id="new-game-panel-voice"
          aria-labelledby="new-game-tab-voice"
        >
          <VoiceGameFlow
            groupId={groupId}
            onCreate={create}
            onCreated={() => {
              setDraft(null);
              setAiInfo(null);
              setMode("manual");
            }}
            onEdit={(next) =>
              openInForm(next, {
                tone: "ok",
                text: "Rascunho por voz: revê e carrega em Criar jogo.",
              })
            }
          />
        </div>
      ) : (
        <div
          role="tabpanel"
          id="new-game-panel-manual"
          aria-labelledby="new-game-tab-manual"
          className="flex flex-col gap-4"
        >
          {aiInfo ? (
            <Notice tone={aiInfo.tone} role="status">
              {aiInfo.text}
            </Notice>
          ) : null}
          <GameForm
            key={formKey}
            draft={draft}
            groups={groups}
            groupId={groupId}
            submitLabel="Criar jogo"
            onSubmit={create}
          />
        </div>
      )}
    </div>
  );
}
