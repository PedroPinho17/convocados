"use client";

import {
  nextLisbonWeekdayHour,
  type GroupBestSlotDto,
  type ParsedGameDraft,
} from "@convocados/shared";
import { Button, Card, CardTitle } from "@/components/ui";

type Props = {
  data: GroupBestSlotDto | null;
  loading?: boolean;
  onUseSlot: (draft: ParsedGameDraft) => void;
};

function pct(rate: number) {
  return `${Math.round(rate * 100)}%`;
}

/**
 * Cartão compacto: melhor horário e campo do grupo (ou empty state).
 */
export function GroupBestSlotCard({ data, loading, onUseSlot }: Props) {
  if (loading || !data) {
    return (
      <Card data-testid="group-best-slot-card">
        <CardTitle>Melhor horário e campo</CardTitle>
        <p className="text-sm text-muted">A analisar o histórico…</p>
      </Card>
    );
  }

  if (!data.enoughData || !data.bestDayTime) {
    return (
      <Card data-testid="group-best-slot-card">
        <CardTitle>Melhor horário e campo</CardTitle>
        <p className="text-sm text-muted" data-testid="group-best-slot-empty">
          Ainda precisamos de pelo menos {data.minGamesRequired} jogos neste grupo
          para sugerir o melhor horário.
        </p>
        <p className="mt-2 text-xs text-muted">
          Analisámos {data.gamesAnalyzed}{" "}
          {data.gamesAnalyzed === 1 ? "jogo" : "jogos"}.
        </p>
      </Card>
    );
  }

  const slot = data.bestDayTime;
  const venue = data.bestVenue;

  function useSlot() {
    const startsAt = nextLisbonWeekdayHour(slot.weekday, slot.hour);
    onUseSlot({
      startsAt,
      venueId: venue?.id ?? null,
      location: venue?.name,
      venueName: venue?.name,
    });
  }

  return (
    <Card data-testid="group-best-slot-card">
      <CardTitle>Melhor horário e campo</CardTitle>
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="font-medium text-ink">Horário</dt>
          <dd className="text-muted" data-testid="group-best-slot-time">
            {slot.label}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-ink">Ocupação média</dt>
          <dd className="text-muted">{pct(slot.avgFillRate)}</dd>
        </div>
        {venue ? (
          <div>
            <dt className="font-medium text-ink">Campo</dt>
            <dd className="text-muted" data-testid="group-best-slot-venue">
              {venue.name} · {pct(venue.avgFillRate)}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="font-medium text-ink">Jogos analisados</dt>
          <dd className="text-muted">{data.gamesAnalyzed}</dd>
        </div>
      </dl>
      <Button
        className="mt-4 w-full sm:w-auto"
        data-testid="group-best-slot-use"
        onClick={useSlot}
      >
        Criar jogo neste horário
      </Button>
    </Card>
  );
}
