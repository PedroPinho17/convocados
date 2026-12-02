import { describe, expect, it } from "vitest";
import {
  formatGroupSlotLabel,
  nextLisbonWeekdayHour,
} from "../index.js";

describe("formatGroupSlotLabel", () => {
  it("formata dia e hora em pt-PT", () => {
    expect(formatGroupSlotLabel(4, 21)).toBe("Quinta-feira às 21:00");
    expect(formatGroupSlotLabel(6, 9)).toBe("Sábado às 09:00");
  });
});

describe("nextLisbonWeekdayHour", () => {
  it("usa o próximo dia da semana em Europe/Lisbon", () => {
    // Segunda 2 Jun 2025 10:00 Lisbon = 09:00Z
    const from = new Date("2025-06-02T09:00:00.000Z");
    const iso = nextLisbonWeekdayHour(4, 21, from); // próxima quinta 21h
    // 5 Jun 2025 21:00 Lisbon (WEST) = 20:00Z
    expect(iso).toBe("2025-06-05T20:00:00.000Z");
  });

  it("se o horário de hoje já passou, salta uma semana", () => {
    // Quinta 5 Jun 2025 22:00 Lisbon = 21:00Z
    const from = new Date("2025-06-05T21:00:00.000Z");
    const iso = nextLisbonWeekdayHour(4, 21, from);
    expect(iso).toBe("2025-06-12T20:00:00.000Z");
  });
});
