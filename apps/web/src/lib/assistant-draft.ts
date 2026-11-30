import type { ParsedGameDraft } from "@convocados/shared";

const KEY = "convocados:assistant-draft";

/** Guarda o rascunho para o formulário Novo jogo em /games. */
export function stashAssistantDraft(draft: ParsedGameDraft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // private mode / quota
  }
}

/** Lê e apaga o rascunho guardado (uma vez). */
export function takeAssistantDraft(): ParsedGameDraft | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    return JSON.parse(raw) as ParsedGameDraft;
  } catch {
    return null;
  }
}
