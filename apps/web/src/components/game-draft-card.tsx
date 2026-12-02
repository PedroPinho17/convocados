"use client";

import Link from "next/link";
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
import { Button } from "@/components/ui";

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

export function formatDraftWhen(iso: string) {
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
  pending?: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onCancel: () => void;
  onPickVenue?: (venueId: string, venueName: string) => void;
}) {
  const d = action.payload;
  const sport = d.sport ?? "football";
  const when = d.startsAt ? formatDraftWhen(d.startsAt) : null;
  const total = d.totalPriceCents ?? 0;
  const perPerson =
    d.slots != null ? formatEuros(sharePerPlayerCents(total, d.slots)) : null;
  const venueLabel = d.venueName
    ? d.location && d.location !== d.venueName
      ? `${d.venueName} (${d.location})`
      : d.venueName
    : d.location;
  const venueOptions = action.venueOptions ?? [];

  return (
    <div
      data-testid="assistant-draft-card"
      className="rounded-2xl bg-surface p-4 shadow-[var(--shadow-card)] ring-1 ring-brand/20"
    >
      <p className="font-display text-lg font-semibold">Rascunho de jogo</p>
      <dl className="mt-3 grid gap-2 text-sm">
        <Row label="Título" value={d.title} />
        <Row label="Desporto" value={SPORTS[sport].label} />
        {when ? (
          <>
            <Row label="Dia" value={`${when.weekday}, ${when.date}`} />
            <Row label="Hora" value={when.hour} />
          </>
        ) : (
          <Row label="Quando" value={null} />
        )}
        <Row label="Local" value={venueLabel} />
        <Row label="Grupo" value={d.groupName} />
        <Row label="Vagas" value={d.slots != null ? String(d.slots) : null} />
        <Row label="Suplentes" value={d.subs != null ? String(d.subs) : null} />
        <Row label="Custo total" value={formatEuros(total)} />
        <Row label="Custo por pessoa" value={perPerson} />
      </dl>
      {action.missingFields.length > 0 ? (
        <p className="mt-3 text-sm text-warn" role="status">
          Falta: {formatAssistantMissingFields(action.missingFields)}. Completa
          com Editar ou responde no chat.
        </p>
      ) : null}
      {action.needsVenue && venueOptions.length > 0 && onPickVenue ? (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-sm text-muted">Escolhe o campo:</p>
          <div className="flex flex-wrap gap-2">
            {venueOptions.slice(0, 3).map((v) => (
              <Button
                key={v.id}
                type="button"
                variant="secondary"
                disabled={creating || pending}
                onClick={() => onPickVenue(v.id, v.name)}
              >
                {v.city ? `${v.name} · ${v.city}` : v.name}
              </Button>
            ))}
          </div>
        </div>
      ) : action.needsVenue ? (
        <p className="mt-2 text-sm text-muted">
          Há vários campos possíveis — escolhe um em Editar.
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          data-testid="assistant-draft-create"
          onClick={onConfirm}
          disabled={!canCreate || pending || Boolean(action.needsVenue)}
        >
          {creating ? "A criar…" : "Criar jogo"}
        </Button>
        <Button variant="secondary" onClick={onEdit} disabled={creating}>
          Editar
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={creating}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

export function GameCreatedCard({
  gameId,
  title,
  startsAt,
}: {
  gameId: string;
  title: string;
  startsAt: string;
}) {
  const when = formatDraftWhen(startsAt);
  return (
    <div
      className="rounded-2xl bg-surface p-4 text-sm shadow-[var(--shadow-soft)] ring-1 ring-brand/20"
      data-testid="assistant-success-card"
    >
      <p className="font-display text-base font-semibold">Jogo criado</p>
      <p className="mt-1 font-medium text-ink">{title}</p>
      <p className="text-muted">
        {when.weekday}, {when.date} · {when.hour}
      </p>
      <Link
        href={`/games/${gameId}`}
        className="mt-3 inline-block font-semibold text-brand-strong underline"
      >
        Abrir jogo
      </Link>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="font-medium text-ink">{label}:</dt>
      <dd className="text-muted">{value?.trim() ? value : "—"}</dd>
    </div>
  );
}
