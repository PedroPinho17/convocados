import { Text, View } from "react-native";
import {
  SPORTS,
  createGameSchema,
  formatAssistantMissingFields,
  formatEuros,
  sharePerPlayerCents,
  type CreateGameDraftAction,
  type CreateGameInput,
  type ParsedGameDraft,
} from "@convocados/shared";
import { Button } from "./ui";
import { radius, useThemedStyles, type Palette } from "../lib/theme";

/** Rascunho completo → pedido de criação (null se ainda falta algo). */
export function draftToCreateInput(draft: ParsedGameDraft): CreateGameInput | null {
  const parsed = createGameSchema.safeParse({
    title: draft.title,
    location: draft.location,
    startsAt: draft.startsAt,
    slots: draft.slots,
    subs: draft.subs,
    totalPriceCents: draft.totalPriceCents,
    sport: draft.sport ?? "football",
    venueId: draft.venueId ?? null,
    groupId: draft.groupId ?? null,
  });
  return parsed.success ? parsed.data : null;
}

export function formatWhen(iso: string) {
  const d = new Date(iso);
  const weekday = new Intl.DateTimeFormat("pt-PT", {
    weekday: "long",
    timeZone: "Europe/Lisbon",
  }).format(d);
  const date = d.toLocaleDateString("pt-PT", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Lisbon",
  });
  const hour = d.toLocaleTimeString("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  });
  return { weekday, date, hour };
}

export function GameDraftCard({
  action,
  canCreate,
  creating,
  pending,
  onConfirm,
  onEdit,
  onCancel,
  onPickVenue,
}: {
  action: CreateGameDraftAction;
  canCreate: boolean;
  creating: boolean;
  pending: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onCancel: () => void;
  onPickVenue?: (venueId: string, venueName: string) => void;
}) {
  const s = useThemedStyles(styles);
  const d = action.payload;
  const sport = d.sport ?? "football";
  const when = d.startsAt ? formatWhen(d.startsAt) : null;
  const total = d.totalPriceCents ?? 0;
  const perPerson =
    d.slots != null ? formatEuros(sharePerPlayerCents(total, d.slots)) : "—";
  const venueLabel = d.venueName
    ? d.location && d.location !== d.venueName
      ? `${d.venueName} (${d.location})`
      : d.venueName
    : (d.location ?? "—");
  const venueOptions = action.venueOptions ?? [];

  return (
    <View style={s.draftCard}>
      <Text style={s.draftTitle}>Rascunho de jogo</Text>
      <Text style={s.draftLine}>Título: {d.title ?? "—"}</Text>
      <Text style={s.draftLine}>Desporto: {SPORTS[sport].label}</Text>
      <Text style={s.draftLine}>
        Dia: {when ? `${when.weekday}, ${when.date}` : "—"}
      </Text>
      <Text style={s.draftLine}>Hora: {when?.hour ?? "—"}</Text>
      <Text style={s.draftLine}>Local: {venueLabel}</Text>
      <Text style={s.draftLine}>Grupo: {d.groupName ?? "—"}</Text>
      <Text style={s.draftLine}>Vagas: {d.slots ?? "—"}</Text>
      <Text style={s.draftLine}>Suplentes: {d.subs ?? "—"}</Text>
      <Text style={s.draftLine}>Custo total: {formatEuros(total)}</Text>
      <Text style={s.draftLine}>Custo por pessoa: {perPerson}</Text>
      {action.missingFields.length > 0 ? (
        <Text style={s.warn}>
          Falta: {formatAssistantMissingFields(action.missingFields)}. Completa
          com Editar ou no chat.
        </Text>
      ) : null}
      {action.needsVenue && venueOptions.length > 0 && onPickVenue ? (
        <View style={s.venuePick}>
          <Text style={s.hint}>Escolhe o campo:</Text>
          {venueOptions.slice(0, 3).map((v) => (
            <Button
              key={v.id}
              label={v.city ? `${v.name} · ${v.city}` : v.name}
              variant="secondary"
              disabled={creating || pending}
              onPress={() => onPickVenue(v.id, v.name)}
            />
          ))}
        </View>
      ) : action.needsVenue ? (
        <Text style={s.hint}>
          Há vários campos possíveis — escolhe um em Editar.
        </Text>
      ) : null}
      <View style={s.draftActions}>
        <Button
          label={creating ? "A criar…" : "Criar jogo"}
          onPress={onConfirm}
          disabled={!canCreate || pending || Boolean(action.needsVenue)}
          loading={creating}
        />
        <Button label="Editar" variant="secondary" onPress={onEdit} disabled={creating} />
        <Button label="Cancelar" variant="ghost" onPress={onCancel} disabled={creating} />
      </View>
    </View>
  );
}

const styles = (c: Palette) => ({
  draftCard: {
    alignSelf: "flex-start" as const,
    width: "100%" as const,
    maxWidth: 420,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.brand,
    padding: 14,
    marginBottom: 4,
  },
  draftTitle: { fontSize: 17, fontWeight: "700" as const, color: c.ink, marginBottom: 6 },
  draftLine: { fontSize: 14, color: c.muted, marginBottom: 2 },
  warn: { fontSize: 14, color: c.warn, marginTop: 8 },
  hint: { fontSize: 14, color: c.muted, marginTop: 6 },
  venuePick: { gap: 8, marginTop: 10 },
  draftActions: { gap: 8, marginTop: 12 },
});
