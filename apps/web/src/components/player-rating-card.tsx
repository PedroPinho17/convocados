"use client";

import { useEffect, useState } from "react";
import type { PlayerRatingHistoryDto, Sport } from "@convocados/shared";
import { SPORTS } from "@convocados/shared";
import { ApiError, getPlayerRatingHistory } from "@/lib/api";
import { Card, CardTitle } from "@/components/ui";

function RatingSparkline({
  points,
}: {
  points: { after: number; createdAt: string }[];
}) {
  if (points.length === 0) {
    return (
      <svg viewBox="0 0 240 64" className="h-16 w-full text-muted" aria-hidden="true">
        <line x1="0" y1="32" x2="240" y2="32" stroke="currentColor" strokeWidth="1" strokeDasharray="4 4" />
      </svg>
    );
  }
  const values = points.map((p) => p.after);
  const min = Math.min(...values) - 10;
  const max = Math.max(...values) + 10;
  const span = Math.max(1, max - min);
  const coords = values.map((v, i) => {
    const x = values.length === 1 ? 120 : (i / (values.length - 1)) * 240;
    const y = 56 - ((v - min) / span) * 48;
    return `${x},${y}`;
  });
  return (
    <svg
      viewBox="0 0 240 64"
      className="h-16 w-full text-brand-strong"
      role="img"
      aria-label="Evolução do rating"
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={coords.join(" ")}
      />
    </svg>
  );
}

export function PlayerRatingCard({
  userId,
  sport = "football",
}: {
  userId: string;
  sport?: Sport;
}) {
  const [data, setData] = useState<PlayerRatingHistoryDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPlayerRatingHistory(userId, sport)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError ? err.message : "Não foi possível carregar o rating.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [userId, sport]);

  const lastFive = [...(data?.history ?? [])].slice(-5).reverse();

  return (
    <Card>
      <CardTitle>Rating ({SPORTS[sport]?.label ?? sport})</CardTitle>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {!data && !error ? <p className="text-sm text-muted">A carregar…</p> : null}
      {data ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline gap-3">
            <p className="font-display text-3xl font-semibold tabular-nums">
              {Math.round(data.rating)}
            </p>
            <p className="text-sm text-muted">
              {data.gamesCounted}{" "}
              {data.gamesCounted === 1 ? "jogo contado" : "jogos contados"}
            </p>
          </div>
          <RatingSparkline points={data.history} />
          {lastFive.length > 0 ? (
            <ul className="flex flex-wrap gap-2 text-sm">
              {lastFive.map((h) => (
                <li
                  key={`${h.gameId}-${h.createdAt}`}
                  className={
                    h.delta > 0
                      ? "text-ok"
                      : h.delta < 0
                        ? "text-danger"
                        : "text-muted"
                  }
                >
                  {h.delta > 0 ? `+${Math.round(h.delta)}` : Math.round(h.delta)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Ainda sem jogos com resultado.</p>
          )}
        </div>
      ) : null}
    </Card>
  );
}
