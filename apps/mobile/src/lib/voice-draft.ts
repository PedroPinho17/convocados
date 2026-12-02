import { aiRemainingText, type CreateGameDraftAction } from "@convocados/shared";
import { ApiError, parseGameText, transcribeAudio } from "./api";

/**
 * Criar um jogo por voz: transcrever a gravação e transformar o texto (editável)
 * num rascunho. Usado pelo Assistente e pelo separador "Por voz" do Novo jogo.
 */

export const MIN_TRANSCRIPT = 10;

type Fail = { ok: false; error: string };
type Ok<T> = T & { ok: true; notice: string | null };

/** A gravação do expo-audio (HIGH_QUALITY) é AAC em .m4a. */
export async function transcribeRecording(uri: string): Promise<Ok<{ text: string }> | Fail> {
  try {
    const { text, remainingToday } = await transcribeAudio(uri, "voz.m4a", "audio/m4a");
    const clean = text.trim();
    if (!clean) {
      return { ok: false, error: "Não conseguimos ouvir nada. Tenta gravar outra vez." };
    }
    return { ok: true, text: clean, notice: aiRemainingText(remainingToday) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof ApiError ? err.message : "A transcrição falhou. Tenta outra vez.",
    };
  }
}

export async function draftFromTranscript(
  text: string,
  groupId?: string | null,
): Promise<Ok<{ action: CreateGameDraftAction }> | Fail> {
  const clean = text.trim();
  if (clean.length < MIN_TRANSCRIPT) {
    return { ok: false, error: "Escreve pelo menos 10 caracteres (ou grava outra vez)." };
  }
  try {
    const { action, remainingToday } = await parseGameText({
      text: clean,
      ...(groupId ? { groupId } : {}),
    });
    return { ok: true, action, notice: aiRemainingText(remainingToday) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof ApiError ? err.message : "Não foi possível analisar o texto.",
    };
  }
}
