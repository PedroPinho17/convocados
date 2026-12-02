import { aiRemainingText, type CreateGameDraftAction } from "@convocados/shared";
import { ApiError, parseGameText, transcribeAudio } from "@/lib/api";

/**
 * Criar um jogo por voz: transcrever a gravação e transformar o texto (editável)
 * num rascunho. Usado pelo Assistente e pelo separador "Por voz" do Novo jogo.
 */

export const MIN_TRANSCRIPT = 10;

type Fail = { ok: false; error: string };
type Ok<T> = T & { ok: true; notice: string | null };

/** Nome com a extensão certa: a API valida o tipo pelo MIME ou pela extensão. */
export function audioFilename(mime: string): string {
  if (mime.includes("ogg")) return "voz.ogg";
  if (mime.includes("mp4") || mime.includes("m4a")) return "voz.m4a";
  return "voz.webm";
}

export async function transcribeRecording(blob: Blob): Promise<Ok<{ text: string }> | Fail> {
  try {
    const { text, remainingToday } = await transcribeAudio(blob, audioFilename(blob.type));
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
