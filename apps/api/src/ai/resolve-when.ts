import { TIME_ZONE, lisbonToUtcIso } from './ai-draft.js';

/** Nomes de dias (pt-PT) → 0=domingo … 6=sábado. */
const WEEKDAY_ALIASES: Record<string, number> = {
  domingo: 0,
  dom: 0,
  'segunda-feira': 1,
  segunda: 1,
  'seg.': 1,
  seg: 1,
  'terça-feira': 2,
  terca: 2,
  terça: 2,
  ter: 2,
  'quarta-feira': 3,
  quarta: 3,
  qua: 3,
  'quinta-feira': 4,
  quinta: 4,
  qui: 4,
  'sexta-feira': 5,
  sexta: 5,
  sex: 5,
  sabado: 6,
  sábado: 6,
  sab: 6,
};

const WEEKDAY_NAMES = [
  'domingo',
  'segunda',
  'terça',
  'quarta',
  'quinta',
  'sexta',
  'sábado',
];

/** Partes da data/hora num instante, em Portugal. */
export function lisbonClock(at: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
      get('weekday'),
    ),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
  };
}

/** Normaliza texto pt (minúsculas, sem acentos). */
export function foldPt(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Interpreta horas em português: "21h", "21:00", "9 da noite", "9h da noite",
 * "meio-dia", "meia-noite". Devolve "HH:MM" ou null.
 */
export function parseTimePt(raw: string): string | null {
  const s = foldPt(raw).replace(/\s+/g, ' ');
  if (s === 'meio-dia' || s === 'meio dia' || s === 'meiodia') return '12:00';
  if (s === 'meia-noite' || s === 'meia noite' || s === 'meianoite') {
    return '00:00';
  }
  const colon = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (colon) {
    const h = Number(colon[1]);
    const m = Number(colon[2]);
    if (h > 23 || m > 59) return null;
    return `${String(h).padStart(2, '0')}:${colon[2]}`;
  }
  const hOnly = /^(\d{1,2})\s*h(?:oras?)?(?:(\d{2}))?$/.exec(s);
  if (hOnly) {
    const h = Number(hOnly[1]);
    const m = hOnly[2] ? Number(hOnly[2]) : 0;
    if (h > 23 || m > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const night = /^(\d{1,2})\s*h?\s*(?:da|de)\s*noite$/.exec(s);
  if (night) {
    let h = Number(night[1]);
    if (h < 12) h += 12;
    if (h > 23) return null;
    return `${String(h).padStart(2, '0')}:00`;
  }
  const afternoon = /^(\d{1,2})\s*h?\s*(?:da|de)\s*tarde$/.exec(s);
  if (afternoon) {
    let h = Number(afternoon[1]);
    if (h < 12) h += 12;
    if (h > 23) return null;
    return `${String(h).padStart(2, '0')}:00`;
  }
  return null;
}

export type ResolveWhenInput = {
  /** Dia relativo: "sexta", "amanhã", "hoje", "sábado que vem", "proxima segunda", … */
  day?: string | null;
  /** Hora: "21h", "21:00", "9 da noite" */
  time?: string | null;
};

export type ResolveWhenOk = {
  ok: true;
  startsAt: string;
  /** Data local AAAA-MM-DD em Portugal. */
  date: string;
  /** Hora local HH:MM. */
  time: string;
  weekdayName: string;
};

export type ResolveWhenErr = {
  ok: false;
  error: string;
};

/**
 * Resolve expressões relativas de dia/hora em Portugal, sem confiar no LLM para
 * datas de calendário. "sexta" = próxima sexta; se hoje é sexta e a hora já
 * passou, usa a sexta seguinte. Rejeita datas no passado.
 */
export function resolveRelativeWhen(
  input: ResolveWhenInput,
  now: Date,
): ResolveWhenOk | ResolveWhenErr {
  const timeRaw = (input.time ?? '').trim();
  const dayRaw = (input.day ?? '').trim();
  if (!dayRaw && !timeRaw) {
    return { ok: false, error: 'Falta o dia e a hora.' };
  }
  if (!timeRaw) return { ok: false, error: 'Falta a hora.' };
  if (!dayRaw) return { ok: false, error: 'Falta o dia.' };

  const time = parseTimePt(timeRaw);
  if (!time) return { ok: false, error: 'Hora inválida.' };

  const clock = lisbonClock(now);
  const dayFold = foldPt(dayRaw).replace(/\s+/g, ' ');

  let targetWeekday: number | null = null;
  let forceNextWeek = false;
  let offsetDays: number | null = null;

  if (dayFold === 'hoje') {
    offsetDays = 0;
  } else if (dayFold === 'amanha' || dayFold === 'amanhã') {
    offsetDays = 1;
  } else {
    const nextWeek =
      /\b(que vem|proxima|próxima|seguinte)\b/.test(dayFold) ||
      dayFold.endsWith(' que vem');
    forceNextWeek = nextWeek;

    const name = dayFold
      .replace(/\b(proxima|próxima|seguinte)\b/g, '')
      .replace(/\bque vem\b/g, '')
      .replace(/\bfeira\b/g, '')
      .replace(/-/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const compact = name.replace(/ /g, '');
    targetWeekday =
      WEEKDAY_ALIASES[name] ??
      WEEKDAY_ALIASES[compact] ??
      WEEKDAY_ALIASES[`${name}-feira`] ??
      null;
    if (targetWeekday === null) {
      return { ok: false, error: 'Não percebi o dia.' };
    }
  }

  const [th, tm] = time.split(':').map(Number) as [number, number];

  let dateStr: string;
  if (offsetDays !== null) {
    dateStr = addLisbonDays(clock.date, offsetDays);
  } else {
    const todayWd = clock.weekday;
    let delta = (targetWeekday! - todayWd + 7) % 7;
    if (delta === 0) {
      const minutesNow = clock.hour * 60 + clock.minute;
      const minutesGame = th * 60 + tm;
      if (minutesGame <= minutesNow || forceNextWeek) delta = 7;
    }
    dateStr = addLisbonDays(clock.date, delta);
  }

  const iso = lisbonToUtcIso(dateStr, time);
  if (!iso) return { ok: false, error: 'Data inválida.' };
  if (Date.parse(iso) <= now.getTime()) {
    return { ok: false, error: 'A data já passou.' };
  }

  const wd = lisbonClock(new Date(iso)).weekday;
  return {
    ok: true,
    startsAt: iso,
    date: dateStr,
    time,
    weekdayName: WEEKDAY_NAMES[wd]!,
  };
}

/** Soma dias a uma data AAAA-MM-DD (calendário civil, sem fuso). */
export function addLisbonDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const utc = Date.UTC(y, m - 1, d + days);
  const dt = new Date(utc);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}
