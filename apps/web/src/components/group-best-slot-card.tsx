"use client";

import { bestSlotDraft, type GroupBestSlotDto, type ParsedGameDraft } from "@convocados/shared";
import { Button, Card, CardTitle } from "@/components/ui";

type Props = {
  data: GroupBestSlotDto | null;
  loading?: boolean;
  /** O pedido falhou: mostra o erro e "Tentar outra vez". */
  error?: boolean;
  onRetry?: () => void;
  onUseSlot: (draft: ParsedGameDraft) => void;
};

function pct(rate: number) {
  return `${Math.round(rate * 100)}%`;
}

/**
 * Cartão compacto: melhor horário e campo do grupo (ou empty state).
 */
export function GroupBestSlotCard({ data, loading, error, onRetry, onUseSlot }: Props) {
  if (loading) {
    return (
      <Card data-testid="group-best-slot-card">
        <CardTitle>Melhor horário e campo</CardTitle>
        <p className="text-sm text-muted" role="status">
          A analisar o histórico…
        </p>
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card data-testid="group-best-slot-card">
        <CardTitle>Melhor horário e campo</CardTitle>
        <p className="text-sm text-muted" data-testid="group-best-slot-error" role="alert">
          Não foi possível analisar o histórico.
        </p>
        {onRetry ? (
          <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
            Tentar outra vez
          </Button>
        ) : null}
      </Card>
    );
  }

  const draft = bestSlotDraft(data);
  if (!draft || !data.bestDayTime) {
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
        // Calculado no clique: "a próxima quinta" depende de quando se carrega.
        onClick={() => onUseSlot(bestSlotDraft(data) ?? draft)}
      >
        Criar jogo neste horário
      </Button>
    </Card>
  );
}
