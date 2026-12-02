import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { lisbonClock, type GroupBestSlotDto } from "@convocados/shared";
import { GroupBestSlotCard } from "../components/group-best-slot-card";

jest.mock("../lib/theme", () => {
  const palette = {
    ink: "#111",
    muted: "#666",
    brand: "#15803d",
    brandStrong: "#166534",
    brandInk: "#fff",
    brandSoft: "#dcfce7",
    surface: "#fff",
    surface2: "#f4f4f5",
    canvas: "#fafafa",
    line: "#e4e4e7",
    danger: "#b91c1c",
    warn: "#a16207",
  };
  return {
    radius: { sm: 8, md: 12, lg: 16 },
    usePalette: () => palette,
    useThemedStyles: (fn: (c: typeof palette) => Record<string, unknown>) => fn(palette),
  };
});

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

describe("GroupBestSlotCard (mobile)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("a carregar: só 'A analisar o histórico…'", async () => {
    await render(<GroupBestSlotCard data={null} loading onUseSlot={jest.fn()} />);
    expect(screen.getByText("A analisar o histórico…")).toBeTruthy();
    expect(screen.queryByTestId("group-best-slot-error")).toBeNull();
  });

  it("erro: mensagem e 'Tentar outra vez' (não fica preso a carregar)", async () => {
    const onRetry = jest.fn();
    await render(
      <GroupBestSlotCard data={null} error onRetry={onRetry} onUseSlot={jest.fn()} />,
    );
    expect(screen.getByTestId("group-best-slot-error")).toHaveTextContent(
      "Não foi possível analisar o histórico.",
    );
    expect(screen.queryByText("A analisar o histórico…")).toBeNull();
    await fireEvent.press(screen.getByText("Tentar outra vez"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("empty state quando não há dados suficientes", async () => {
    await render(<GroupBestSlotCard data={empty} onUseSlot={jest.fn()} />);
    expect(screen.getByTestId("group-best-slot-empty")).toHaveTextContent(
      /pelo menos 3 jogos/,
    );
    expect(screen.queryByTestId("group-best-slot-use")).toBeNull();
  });

  it("mostra horário, campo e preenche o rascunho com a próxima quinta às 21:30", async () => {
    const onUseSlot = jest.fn();
    await render(<GroupBestSlotCard data={populated} onUseSlot={onUseSlot} />);
    expect(screen.getByTestId("group-best-slot-time")).toHaveTextContent(
      "Quinta-feira às 21:30",
    );
    expect(screen.getByTestId("group-best-slot-venue")).toHaveTextContent(
      /Campo de Romariz/,
    );
    await fireEvent.press(screen.getByTestId("group-best-slot-use"));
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
