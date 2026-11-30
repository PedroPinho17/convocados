import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Svg, { Line, Polyline } from "react-native-svg";
import { SPORTS, type PlayerRatingHistoryDto, type Sport } from "@convocados/shared";
import { ApiError, getPlayerRatingHistory } from "../lib/api";
import { Card, CardTitle, Muted } from "./ui";
import { usePalette, useThemedStyles, type Palette } from "../lib/theme";

function RatingSparkline({
  points,
  color,
  muted,
}: {
  points: { after: number }[];
  color: string;
  muted: string;
}) {
  if (points.length === 0) {
    return (
      <Svg width="100%" height={64} viewBox="0 0 240 64">
        <Line
          x1="0"
          y1="32"
          x2="240"
          y2="32"
          stroke={muted}
          strokeWidth="1"
          strokeDasharray="4 4"
        />
      </Svg>
    );
  }
  const values = points.map((p) => p.after);
  const min = Math.min(...values) - 10;
  const max = Math.max(...values) + 10;
  const span = Math.max(1, max - min);
  const coords = values
    .map((v, i) => {
      const x = values.length === 1 ? 120 : (i / (values.length - 1)) * 240;
      const y = 56 - ((v - min) / span) * 48;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <Svg width="100%" height={64} viewBox="0 0 240 64" accessibilityLabel="Evolução do rating">
      <Polyline
        points={coords}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function PlayerRatingCard({
  userId,
  sport = "football",
}: {
  userId: string;
  sport?: Sport;
}) {
  const s = useThemedStyles(styles);
  const c = usePalette();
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
          err instanceof ApiError
            ? err.message
            : "Não foi possível carregar o rating.",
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
      {error ? <Text style={s.error}>{error}</Text> : null}
      {!data && !error ? <Muted>A carregar…</Muted> : null}
      {data ? (
        <View style={s.body}>
          <View style={s.row}>
            <Text style={s.rating}>{Math.round(data.rating)}</Text>
            <Muted>
              {data.gamesCounted}{" "}
              {data.gamesCounted === 1 ? "jogo contado" : "jogos contados"}
            </Muted>
          </View>
          <RatingSparkline
            points={data.history}
            color={c.brand}
            muted={c.muted}
          />
          {lastFive.length > 0 ? (
            <View style={s.deltas}>
              {lastFive.map((h) => (
                <Text
                  key={`${h.gameId}-${h.createdAt}`}
                  style={[
                    s.delta,
                    h.delta > 0
                      ? { color: c.ok }
                      : h.delta < 0
                        ? { color: c.danger }
                        : { color: c.muted },
                  ]}
                >
                  {h.delta > 0 ? `+${Math.round(h.delta)}` : Math.round(h.delta)}
                </Text>
              ))}
            </View>
          ) : (
            <Muted>Ainda sem jogos com resultado.</Muted>
          )}
        </View>
      ) : null}
    </Card>
  );
}

const styles = (c: Palette) => ({
  body: { gap: 10 },
  row: { flexDirection: "row" as const, alignItems: "baseline" as const, gap: 12 },
  rating: { fontSize: 32, fontWeight: "700" as const, color: c.ink },
  deltas: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 10 },
  delta: { fontSize: 14, fontWeight: "600" as const },
  error: { color: c.danger, fontSize: 14 },
});
