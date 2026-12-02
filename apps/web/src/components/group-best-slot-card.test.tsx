import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { GroupBestSlotDto } from "@convocados/shared";
import { GroupBestSlotCard } from "./group-best-slot-card";

const populated: GroupBestSlotDto = {
  enoughData: true,
  gamesAnalyzed: 5,
  minGamesRequired: 3,
  bestDayTime: {
    weekday: 4,
    hour: 21,
    label: "Quinta-feira às 21:00",
    avgFillRate: 0.9,
    avgConfirmed: 9,
    gamesCount: 3,
  },
  bestVenue: {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    name: "Campo de Romariz",
    avgFillRate: 0.85,
    gamesCount: 4,
  },
  topSlots: [],
};

const empty: GroupBestSlotDto = {
  enoughData: false,
  gamesAnalyzed: 1,
  minGamesRequired: 3,
  bestDayTime: null,
  bestVenue: null,
  topSlots: [],
};

describe("GroupBestSlotCard", () => {
  it("empty state quando não há dados suficientes", () => {
    render(<GroupBestSlotCard data={empty} onUseSlot={vi.fn()} />);
    expect(screen.getByTestId("group-best-slot-empty")).toHaveTextContent(
      /pelo menos 3 jogos/,
    );
    expect(screen.queryByTestId("group-best-slot-use")).not.toBeInTheDocument();
  });

  it("mostra horário, campo e preenche o rascunho", async () => {
    const onUseSlot = vi.fn();
    render(<GroupBestSlotCard data={populated} onUseSlot={onUseSlot} />);
    expect(screen.getByTestId("group-best-slot-time")).toHaveTextContent(
      "Quinta-feira às 21:00",
    );
    expect(screen.getByTestId("group-best-slot-venue")).toHaveTextContent(
      "Campo de Romariz",
    );
    await userEvent.click(screen.getByTestId("group-best-slot-use"));
    expect(onUseSlot).toHaveBeenCalledWith(
      expect.objectContaining({
        venueId: populated.bestVenue!.id,
        location: "Campo de Romariz",
        startsAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      }),
    );
  });
});
