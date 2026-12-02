import { describe, expect, it } from "vitest";
import {
  bestSlotDraft,
  formatGroupSlotLabel,
  lisbonClock,
  lisbonToUtcIso,
  nextLisbonWeekdayHour,
  type GroupBestSlotDto,
} from "../index.js";

describe("formatGroupSlotLabel", () => {
  it("formata dia, hora e minutos em pt-PT", () => {
    expect(formatGroupSlotLabel(4, 21)).toBe("Quinta-feira às 21:00");
    expect(formatGroupSlotLabel(4, 21, 30)).toBe("Quinta-feira às 21:30");
    expect(formatGroupSlotLabel(6, 9, 5)).toBe("Sábado às 09:05");
  });
});

describe("lisbonToUtcIso", () => {
  it("no inverno, Portugal está em UTC; no verão, UTC+1", () => {
    expect(lisbonToUtcIso("2026-11-27", "21:00")).toBe("2026-11-27T21:00:00.000Z");
    expect(lisbonToUtcIso("2027-07-10", "21:00")).toBe("2027-07-10T20:00:00.000Z");
  });

  it("nos dias de mudança de hora", () => {
    // 28 mar 2027: às 01:00 UTC passa para UTC+1. 21:00 já é hora de verão.
    expect(lisbonToUtcIso("2027-03-28", "21:00")).toBe("2027-03-28T20:00:00.000Z");
    // 31 out 2027: volta a UTC.
    expect(lisbonToUtcIso("2027-10-31", "21:00")).toBe("2027-10-31T21:00:00.000Z");
  });

  it("recusa datas e horas que não existem", () => {
    expect(lisbonToUtcIso("2027-02-31", "21:00")).toBeNull();
    expect(lisbonToUtcIso("2027-11-27", "25:00")).toBeNull();
    expect(lisbonToUtcIso("27/11/2027", "21:00")).toBeNull();
    expect(lisbonToUtcIso("2027-11-27", "21h")).toBeNull();
    // Às 01:00 de 28 mar 2027 o relógio salta para as 02:00: 01:30 não existe.
    expect(lisbonToUtcIso("2027-03-28", "01:30")).toBeNull();
  });
});

describe("lisbonClock", () => {
  it("dá o dia da semana e a hora de Portugal, não os de UTC", () => {
    // 23:30Z de sábado 10 jul 2027 = 00:30 de domingo em Portugal (UTC+1).
    const c = lisbonClock(new Date("2027-07-10T23:30:00.000Z"));
    expect(c).toMatchObject({ date: "2027-07-11", weekday: 0, hour: 0, minute: 30 });
  });
});

describe("nextLisbonWeekdayHour", () => {
  it("usa o próximo dia da semana em Europe/Lisbon", () => {
    // Segunda 2 Jun 2025 10:00 Lisbon = 09:00Z
    const from = new Date("2025-06-02T09:00:00.000Z");
    // 5 Jun 2025 21:00 Lisbon (WEST) = 20:00Z
    expect(nextLisbonWeekdayHour(4, 21, 0, from)).toBe("2025-06-05T20:00:00.000Z");
  });

  it("mantém os minutos (21:30)", () => {
    const from = new Date("2025-06-02T09:00:00.000Z");
    expect(nextLisbonWeekdayHour(4, 21, 30, from)).toBe("2025-06-05T20:30:00.000Z");
  });

  it("hoje, se a hora ainda não passou", () => {
    // Quinta 5 Jun 2025 20:00 Lisbon = 19:00Z → hoje às 21:00
    const from = new Date("2025-06-05T19:00:00.000Z");
    expect(nextLisbonWeekdayHour(4, 21, 0, from)).toBe("2025-06-05T20:00:00.000Z");
  });

  it("se o horário de hoje já passou, salta uma semana", () => {
    // Quinta 5 Jun 2025 22:00 Lisbon = 21:00Z
    const from = new Date("2025-06-05T21:00:00.000Z");
    expect(nextLisbonWeekdayHour(4, 21, 0, from)).toBe("2025-06-12T20:00:00.000Z");
  });

  it("exatamente à hora: é estritamente depois, por isso a semana seguinte", () => {
    // Quinta 5 Jun 2025 21:00:00 Lisbon
    const from = new Date("2025-06-05T20:00:00.000Z");
    expect(nextLisbonWeekdayHour(4, 21, 0, from)).toBe("2025-06-12T20:00:00.000Z");
  });

  it("semana da mudança para a hora de verão (fim de março)", () => {
    // Sábado 27 mar 2027 12:00 Lisbon (UTC) → domingo 28 às 21:00 já em UTC+1
    const from = new Date("2027-03-27T12:00:00.000Z");
    expect(nextLisbonWeekdayHour(0, 21, 0, from)).toBe("2027-03-28T20:00:00.000Z");
  });

  it("hora que não existe (01:30 no dia do salto): primeiro instante válido a seguir", () => {
    const from = new Date("2027-03-27T12:00:00.000Z");
    // 02:00 em hora de verão = 01:00Z
    expect(nextLisbonWeekdayHour(0, 1, 30, from)).toBe("2027-03-28T01:00:00.000Z");
  });

  it("semana da mudança para a hora de inverno (fim de outubro)", () => {
    // Sábado 30 out 2027 12:00 Lisbon (UTC+1) → domingo 31 às 21:00 já em UTC
    const from = new Date("2027-10-30T11:00:00.000Z");
    expect(nextLisbonWeekdayHour(0, 21, 0, from)).toBe("2027-10-31T21:00:00.000Z");
  });
});

describe("bestSlotDraft", () => {
  const base: GroupBestSlotDto = {
    enoughData: true,
    gamesAnalyzed: 5,
    minGamesRequired: 3,
    bestDayTime: {
      weekday: 4,
      hour: 21,
      minute: 30,
      label: "Quinta-feira às 21:30",
      avgFillRate: 0.9,
      avgConfirmed: 9,
      gamesCount: 5,
    },
    bestVenue: { id: "v1", name: "Pavilhão de Arrifana", avgFillRate: 0.9, gamesCount: 5 },
    topSlots: [],
  };

  it("próxima ocorrência do melhor horário + melhor campo", () => {
    const from = new Date("2025-06-02T09:00:00.000Z");
    expect(bestSlotDraft(base, from)).toEqual({
      startsAt: "2025-06-05T20:30:00.000Z",
      venueId: "v1",
      location: "Pavilhão de Arrifana",
      venueName: "Pavilhão de Arrifana",
    });
  });

  it("sem campo: só o horário", () => {
    const draft = bestSlotDraft({ ...base, bestVenue: null }, new Date("2025-06-02T09:00:00.000Z"));
    expect(draft).toMatchObject({ venueId: null, location: undefined });
  });

  it("sem dados suficientes: null", () => {
    expect(bestSlotDraft({ ...base, enoughData: false, bestDayTime: null })).toBeNull();
  });
});
