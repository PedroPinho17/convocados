import type { ParsedGameDraft } from "@convocados/shared";

let pending: ParsedGameDraft | null = null;

export function setPendingDraft(draft: ParsedGameDraft) {
  pending = draft;
}

export function takePendingDraft(): ParsedGameDraft | null {
  const d = pending;
  pending = null;
  return d;
}
