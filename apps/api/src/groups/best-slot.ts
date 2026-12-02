import {
  GROUP_BEST_SLOT_MIN_GAMES,
  formatGroupSlotLabel,
  type GroupBestDayTimeDto,
  type GroupBestSlotDto,
  type GroupBestVenueDto,
} from '@convocados/shared';
import { lisbonClock } from '../ai/resolve-when.js';

export type PastGroupGameRow = {
  id: string;
  startsAt: Date;
  slots: number;
  confirmed: number;
  venueId: string | null;
  venueName: string | null;
};

type SlotAgg = {
  weekday: number;
  hour: number;
  fillSum: number;
  confirmedSum: number;
  gamesCount: number;
  latestStartsAt: number;
};

type VenueAgg = {
  id: string;
  name: string;
  fillSum: number;
  gamesCount: number;
  latestStartsAt: number;
};

function fillRate(confirmed: number, slots: number): number {
  if (slots <= 0) return 0;
  return Math.min(1, confirmed / slots);
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function toDayTimeDto(a: SlotAgg): GroupBestDayTimeDto {
  return {
    weekday: a.weekday,
    hour: a.hour,
    label: formatGroupSlotLabel(a.weekday, a.hour),
    avgFillRate: round4(a.fillSum / a.gamesCount),
    avgConfirmed: round4(a.confirmedSum / a.gamesCount),
    gamesCount: a.gamesCount,
  };
}

function compareSlots(a: SlotAgg, b: SlotAgg): number {
  const fillA = a.fillSum / a.gamesCount;
  const fillB = b.fillSum / b.gamesCount;
  if (fillB !== fillA) return fillB - fillA;
  if (b.gamesCount !== a.gamesCount) return b.gamesCount - a.gamesCount;
  return b.latestStartsAt - a.latestStartsAt;
}

function compareVenues(a: VenueAgg, b: VenueAgg): number {
  const fillA = a.fillSum / a.gamesCount;
  const fillB = b.fillSum / b.gamesCount;
  if (fillB !== fillA) return fillB - fillA;
  if (b.gamesCount !== a.gamesCount) return b.gamesCount - a.gamesCount;
  return b.latestStartsAt - a.latestStartsAt;
}

/**
 * Agrega jogos passados (não cancelados) em slots dia/hora e campos.
 * Sem dados inventados: < minGames → enoughData false e campos a null.
 */
export function computeGroupBestSlot(
  games: PastGroupGameRow[],
  opts: { minGames?: number } = {},
): GroupBestSlotDto {
  const minGames = opts.minGames ?? GROUP_BEST_SLOT_MIN_GAMES;
  const gamesAnalyzed = games.length;

  if (gamesAnalyzed < minGames) {
    return {
      enoughData: false,
      gamesAnalyzed,
      minGamesRequired: minGames,
      bestDayTime: null,
      bestVenue: null,
      topSlots: [],
    };
  }

  const slots = new Map<string, SlotAgg>();
  const venues = new Map<string, VenueAgg>();

  for (const g of games) {
    const clock = lisbonClock(g.startsAt);
    const key = `${clock.weekday}:${clock.hour}`;
    const fill = fillRate(g.confirmed, g.slots);
    const ts = g.startsAt.getTime();

    const slot = slots.get(key);
    if (slot) {
      slot.fillSum += fill;
      slot.confirmedSum += g.confirmed;
      slot.gamesCount += 1;
      slot.latestStartsAt = Math.max(slot.latestStartsAt, ts);
    } else {
      slots.set(key, {
        weekday: clock.weekday,
        hour: clock.hour,
        fillSum: fill,
        confirmedSum: g.confirmed,
        gamesCount: 1,
        latestStartsAt: ts,
      });
    }

    if (g.venueId && g.venueName) {
      const v = venues.get(g.venueId);
      if (v) {
        v.fillSum += fill;
        v.gamesCount += 1;
        v.latestStartsAt = Math.max(v.latestStartsAt, ts);
      } else {
        venues.set(g.venueId, {
          id: g.venueId,
          name: g.venueName,
          fillSum: fill,
          gamesCount: 1,
          latestStartsAt: ts,
        });
      }
    }
  }

  const rankedSlots = [...slots.values()].sort(compareSlots);
  const topSlots = rankedSlots.slice(0, 3).map(toDayTimeDto);
  const bestDayTime = topSlots[0] ?? null;

  const rankedVenues = [...venues.values()].sort(compareVenues);
  const bestVenueRaw = rankedVenues[0];
  const bestVenue: GroupBestVenueDto | null = bestVenueRaw
    ? {
        id: bestVenueRaw.id,
        name: bestVenueRaw.name,
        avgFillRate: round4(bestVenueRaw.fillSum / bestVenueRaw.gamesCount),
        gamesCount: bestVenueRaw.gamesCount,
      }
    : null;

  return {
    enoughData: true,
    gamesAnalyzed,
    minGamesRequired: minGames,
    bestDayTime,
    bestVenue,
    topSlots,
  };
}
