import { z } from 'zod';
import {
  SPORTS,
  createGameSchema,
  sportSchema,
  type AssistantDraftMissingField,
  type AssistantVenueOption,
  type ParsedGameDraft,
  type Sport,
} from '@convocados/shared';
import { lisbonClock, resolveRelativeWhen } from './resolve-when.js';
import { TIME_ZONE } from './ai-draft.js';

/**
 * Campos que o modelo / a ferramenta podem enviar: dia e hora relativos,
 * nunca startsAt (calendário).
 */
export const draftGameFieldsSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  location: z.string().trim().min(1).max(120).optional(),
  /** Expressão relativa: "sexta", "amanhã" — nunca AAAA-MM-DD. */
  day: z.string().trim().min(1).max(40).optional(),
  /** "21h", "21:00", "9h da noite". */
  time: z.string().trim().min(1).max(30).optional(),
  slots: z.coerce.number().int().min(2).max(30).optional(),
  subs: z.coerce.number().int().min(0).max(10).optional(),
  totalEuros: z.coerce.number().min(0).max(10_000).optional(),
  sport: sportSchema.optional(),
  groupName: z.string().trim().min(1).max(60).optional(),
  venueId: z.string().uuid().nullable().optional(),
});
export type DraftGameFields = z.infer<typeof draftGameFieldsSchema>;

/** O que pedimos ao modelo para draft_game: dia relativo, nunca calendário. */
export const draftModelOutputSchema = z.object({
  sport: z.unknown().optional(),
  title: z.unknown().optional(),
  location: z.unknown().optional(),
  /** "sexta", "amanhã", "sábado que vem", "hoje" — NUNCA AAAA-MM-DD. */
  day: z.unknown().optional(),
  /** "21h", "21:00", "9 da noite". */
  time: z.unknown().optional(),
  slots: z.unknown().optional(),
  subs: z.unknown().optional(),
  totalEuros: z.unknown().optional(),
  groupName: z.unknown().optional(),
  notes: z.unknown().optional(),
});

export function buildDraftExtractPrompt(now: Date): string {
  const c = lisbonClock(now);
  const weekdayNames = [
    'domingo',
    'segunda-feira',
    'terça-feira',
    'quarta-feira',
    'quinta-feira',
    'sexta-feira',
    'sábado',
  ];
  return `És um extrator de dados para a app Convocados (jogos amadores em Portugal).
Agora são ${c.time} de ${weekdayNames[c.weekday]}, ${c.date}, fuso ${TIME_ZONE}.
NUNCA calcules datas de calendário (AAAA-MM-DD). Devolve APENAS JSON com:
- "sport": football|futsal|padel|tennis|basketball|volleyball|other (omissão = football)
- "title": título curto, ou omite (nós geramos)
- "location": local ou cidade (ex.: "Romariz", "Pavilhão de Arrifana")
- "day": expressão RELATIVA em português: "hoje", "amanhã", "sexta", "sábado que vem", "próxima quinta" — sem datas numéricas
- "time": "21h" / "21:00" / "9 da noite"
- "slots": número de jogadores (2–30)
- "subs": suplentes (0–10), opcional
- "totalEuros": custo TOTAL do jogo em euros, opcional
- "groupName": nome do grupo se mencionado, opcional
- "notes": dúvida curta em pt-PT, opcional
Não inventes. Se não souberes um campo, omite-o.`;
}

export type DraftDefaults = {
  subs: number;
  totalPriceCents: number;
  sport: Sport;
};

export type VenueHit = { id: string; name: string; city: string | null };

export type BuiltDraft = {
  payload: ParsedGameDraft;
  missingFields: AssistantDraftMissingField[];
  needsVenue: boolean;
  venueOptions: AssistantVenueOption[];
  /** Pronto para createGameSchema quando missingFields está vazio. */
  createInput: z.infer<typeof createGameSchema> | null;
};

function asNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^\d+([.,]\d+)?$/.test(v.trim())) {
    return Number(v.trim().replace(',', '.'));
  }
  return undefined;
}

function asString(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length > 0 ? t : undefined;
}

function generateTitle(
  sport: Sport,
  weekdayName: string | undefined,
  time: string | undefined,
): string {
  const parts: string[] = [SPORTS[sport].label];
  if (weekdayName) parts.push(weekdayName);
  if (time) {
    parts.push(time.replace(/^0/, '').replace(':00', 'h').replace(':', 'h'));
  }
  return parts.join(' ').slice(0, 80);
}

/**
 * Constrói o rascunho do assistente: resolve dia/hora em código, aplica defeitos,
 * valida com createGameSchema e lista missingFields.
 */
export function buildAssistantDraft(opts: {
  raw: unknown;
  now: Date;
  defaults: DraftDefaults;
  venues: VenueHit[];
  groupId?: string | null;
  groupName?: string | null;
  /** Campos da ferramenta (sem startsAt; day/time relativos). */
  fields?: DraftGameFields | null;
}): BuiltDraft {
  const parsed = draftModelOutputSchema.safeParse(opts.raw);
  const m = parsed.success ? parsed.data : {};
  const fields = opts.fields ?? {};

  const sportParsed = sportSchema.safeParse(
    fields.sport ?? asString(m.sport) ?? opts.defaults.sport,
  );
  const sport: Sport = sportParsed.success ? sportParsed.data : 'football';

  const location = fields.location ?? asString(m.location) ?? undefined;

  const day = fields.day ?? asString(m.day);
  const time = fields.time ?? asString(m.time);

  const notesParts: string[] = [];
  const modelNotes = asString(m.notes);
  if (modelNotes) notesParts.push(modelNotes);

  let startsAt: string | undefined;
  let weekdayName: string | undefined;
  let timeLabel: string | undefined;

  if (day || time) {
    const when = resolveRelativeWhen({ day, time }, opts.now);
    if (when.ok) {
      startsAt = when.startsAt;
      weekdayName = when.weekdayName;
      timeLabel = when.time;
    } else {
      notesParts.push(when.error);
    }
  }

  if (startsAt && Date.parse(startsAt) <= opts.now.getTime()) {
    startsAt = undefined;
    notesParts.push('A data já passou.');
  }

  const slots = fields.slots ?? asNumber(m.slots) ?? undefined;
  const subs = fields.subs ?? asNumber(m.subs) ?? opts.defaults.subs;
  let totalPriceCents: number | undefined;
  if (fields.totalEuros !== undefined) {
    totalPriceCents = Math.round(fields.totalEuros * 100);
  } else {
    const euros = asNumber(m.totalEuros);
    if (euros !== undefined) totalPriceCents = Math.round(euros * 100);
    else totalPriceCents = opts.defaults.totalPriceCents;
  }

  let title = fields.title ?? asString(m.title);
  if (!title && (weekdayName || timeLabel || location)) {
    title = generateTitle(sport, weekdayName, timeLabel);
  }

  let venueId = fields.venueId ?? null;
  let venueName: string | undefined;
  let needsVenue = false;
  let venueOptions: AssistantVenueOption[] = [];
  if (!venueId && location && opts.venues.length === 1) {
    venueId = opts.venues[0]!.id;
    venueName = opts.venues[0]!.name;
  } else if (!venueId && opts.venues.length > 1) {
    needsVenue = true;
    venueOptions = opts.venues.slice(0, 3).map((v) => ({
      id: v.id,
      name: v.name,
      city: v.city,
    }));
  } else if (venueId) {
    venueName = opts.venues.find((v) => v.id === venueId)?.name;
  }

  const groupId = opts.groupId ?? null;
  const attemptedGroupName =
    opts.groupName ?? fields.groupName ?? asString(m.groupName);
  if (attemptedGroupName && !groupId) {
    notesParts.push(`Não encontrei o grupo ${attemptedGroupName}.`);
  }

  const payload: ParsedGameDraft = {
    title,
    location,
    startsAt,
    slots: slots !== undefined ? Math.round(slots) : undefined,
    subs: Math.round(subs),
    totalPriceCents: Math.round(totalPriceCents),
    sport,
    venueId,
    groupId,
    ...(groupId && opts.groupName ? { groupName: opts.groupName } : {}),
    ...(venueName ? { venueName } : {}),
  };
  if (notesParts.length > 0) {
    payload.notes = notesParts.join(' ').slice(0, 500);
  }

  const missingFields: AssistantDraftMissingField[] = [];
  const required: AssistantDraftMissingField[] = [
    'title',
    'location',
    'startsAt',
    'slots',
    'subs',
    'totalPriceCents',
    'sport',
  ];
  for (const key of required) {
    const v = payload[key];
    if (v === undefined || v === null || v === '') missingFields.push(key);
  }

  // Validação final com o mesmo schema do create-game.
  let createInput: z.infer<typeof createGameSchema> | null = null;
  if (missingFields.length === 0) {
    const check = createGameSchema.safeParse({
      title: payload.title,
      location: payload.location,
      startsAt: payload.startsAt,
      slots: payload.slots,
      subs: payload.subs,
      totalPriceCents: payload.totalPriceCents,
      sport: payload.sport,
      venueId: payload.venueId ?? null,
      groupId: payload.groupId ?? null,
    });
    if (check.success) {
      createInput = check.data;
    } else {
      for (const issue of check.error.issues) {
        const path = issue.path[0];
        if (
          typeof path === 'string' &&
          (required as string[]).includes(path) &&
          !missingFields.includes(path as AssistantDraftMissingField)
        ) {
          missingFields.push(path as AssistantDraftMissingField);
        }
      }
    }
  }

  return { payload, missingFields, needsVenue, venueOptions, createInput };
}
