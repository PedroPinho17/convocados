import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { lisbonClock, type GroupBestSlotDto } from "@convocados/shared";
import { GroupBestSlotCard } from "./group-best-slot-card";

const populated: GroupBestSlotDto = {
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
  it("a carregar: só 'A analisar o histórico…'", () => {
    render(<GroupBestSlotCard data={null} loading onUseSlot={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("A analisar o histórico…");
    expect(screen.queryByTestId("group-best-slot-error")).not.toBeInTheDocument();
  });

  it("erro: mensagem e 'Tentar outra vez' (não fica preso a carregar)", async () => {
    const onRetry = vi.fn();
    render(<GroupBestSlotCard data={null} error onRetry={onRetry} onUseSlot={vi.fn()} />);
    expect(screen.getByTestId("group-best-slot-error")).toHaveTextContent(
      "Não foi possível analisar o histórico.",
    );
    expect(screen.queryByText("A analisar o histórico…")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tentar outra vez" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("empty state quando não há dados suficientes", () => {
    render(<GroupBestSlotCard data={empty} onUseSlot={vi.fn()} />);
    expect(screen.getByTestId("group-best-slot-empty")).toHaveTextContent(
      /pelo menos 3 jogos/,
    );
    expect(screen.queryByTestId("group-best-slot-use")).not.toBeInTheDocument();
  });

  it("mostra horário, campo e preenche o rascunho com a próxima quinta às 21:30", async () => {
    const onUseSlot = vi.fn();
    render(<GroupBestSlotCard data={populated} onUseSlot={onUseSlot} />);
    expect(screen.getByTestId("group-best-slot-time")).toHaveTextContent(
      "Quinta-feira às 21:30",
    );
    expect(screen.getByTestId("group-best-slot-venue")).toHaveTextContent(
      "Campo de Romariz",
    );
    await userEvent.click(screen.getByTestId("group-best-slot-use"));
    expect(onUseSlot).toHaveBeenCalledWith(
      expect.objectContaining({
        venueId: populated.bestVenue!.id,
        location: "Campo de Romariz",
      }),
    );
    const { startsAt } = onUseSlot.mock.calls[0]![0] as { startsAt: string };
    expect(Date.parse(startsAt)).toBeGreaterThan(Date.now());
    expect(lisbonClock(new Date(startsAt))).toMatchObject({ weekday: 4, time: "21:30" });
  });
});
