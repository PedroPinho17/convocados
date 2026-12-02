import { Text, View } from "react-native";
import { bestSlotDraft, type GroupBestSlotDto, type ParsedGameDraft } from "@convocados/shared";
import { Button, Card, CardTitle, Muted } from "./ui";
import { usePalette } from "../lib/theme";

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

export function GroupBestSlotCard({ data, loading, error, onRetry, onUseSlot }: Props) {
  const c = usePalette();

  if (loading) {
    return (
      <View testID="group-best-slot-card">
        <Card>
          <CardTitle>Melhor horário e campo</CardTitle>
          <Muted>A analisar o histórico…</Muted>
        </Card>
      </View>
    );
  }

  if (error || !data) {
    return (
      <View testID="group-best-slot-card">
        <Card>
          <CardTitle>Melhor horário e campo</CardTitle>
          <Text
            testID="group-best-slot-error"
            accessibilityRole="alert"
            style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}
          >
            Não foi possível analisar o histórico.
          </Text>
          {onRetry ? (
            <Button
              label="Tentar outra vez"
              variant="secondary"
              style={{ marginTop: 12 }}
              onPress={onRetry}
            />
          ) : null}
        </Card>
      </View>
    );
  }

  const draft = bestSlotDraft(data);
  if (!draft || !data.bestDayTime) {
    return (
      <View testID="group-best-slot-card">
        <Card>
          <CardTitle>Melhor horário e campo</CardTitle>
          <Text testID="group-best-slot-empty" style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}>
            Ainda precisamos de pelo menos {data.minGamesRequired} jogos neste grupo
            para sugerir o melhor horário.
          </Text>
          <View style={{ marginTop: 8 }}>
            <Muted>
              Analisámos {data.gamesAnalyzed}{" "}
              {data.gamesAnalyzed === 1 ? "jogo" : "jogos"}.
            </Muted>
          </View>
        </Card>
      </View>
    );
  }

  const slot = data.bestDayTime;
  const venue = data.bestVenue;

  return (
    <View testID="group-best-slot-card">
      <Card>
        <CardTitle>Melhor horário e campo</CardTitle>
        <View style={{ gap: 8 }}>
          <View>
            <Text style={{ fontWeight: "600", color: c.ink, fontSize: 14 }}>Horário</Text>
            <Text testID="group-best-slot-time" style={{ color: c.muted, fontSize: 14 }}>
              {slot.label}
            </Text>
          </View>
          <View>
            <Text style={{ fontWeight: "600", color: c.ink, fontSize: 14 }}>Ocupação média</Text>
            <Text style={{ color: c.muted, fontSize: 14 }}>{pct(slot.avgFillRate)}</Text>
          </View>
          {venue ? (
            <View>
              <Text style={{ fontWeight: "600", color: c.ink, fontSize: 14 }}>Campo</Text>
              <Text testID="group-best-slot-venue" style={{ color: c.muted, fontSize: 14 }}>
                {venue.name} · {pct(venue.avgFillRate)}
              </Text>
            </View>
          ) : null}
          <View>
            <Text style={{ fontWeight: "600", color: c.ink, fontSize: 14 }}>Jogos analisados</Text>
            <Text style={{ color: c.muted, fontSize: 14 }}>{data.gamesAnalyzed}</Text>
          </View>
        </View>
        <Button
          label="Criar jogo neste horário"
          testID="group-best-slot-use"
          style={{ marginTop: 12 }}
          // Calculado no toque: "a próxima quinta" depende de quando se carrega.
          onPress={() => onUseSlot(bestSlotDraft(data) ?? draft)}
        />
      </Card>
    </View>
  );
}
