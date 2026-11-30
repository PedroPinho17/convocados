import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import {
  SPORTS,
  createGameSchema,
  formatAssistantMissingFields,
  formatEuros,
  sharePerPlayerCents,
  type CreateGameDraftAction,
  type AssistantMessageInput,
  type CreateGameInput,
  type ParsedGameDraft,
} from "@convocados/shared";
import { ApiError, askAssistant, createGame } from "../lib/api";
import { setPendingDraft } from "../lib/pending-draft";
import { Button, Notice } from "../components/ui";
import { radius, usePalette, useThemedStyles, type Palette } from "../lib/theme";

type TextMessage = AssistantMessageInput & { id: string; kind: "text" };

type DraftMessage = {
  id: string;
  kind: "draft";
  action: CreateGameDraftAction;
};

type SuccessMessage = {
  id: string;
  kind: "success";
  gameId: string;
  title: string;
  startsAt: string;
};

type ThreadItem = TextMessage | DraftMessage | SuccessMessage;

const EXAMPLES = [
  "Quantos jogos fiz este mês?",
  "Quem falta pagar no próximo jogo?",
  "Marca um jogo sexta às 21h",
  "Campos perto de Romariz",
];

function draftToCreateInput(draft: ParsedGameDraft): CreateGameInput | null {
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

function formatWhen(iso: string) {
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

function plainText(text: string) {
  return text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1");
}

export default function AssistenteScreen() {
  const s = useThemedStyles(styles);
  const c = usePalette();
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const listRef = useRef<FlatList<ThreadItem> | null>(null);
  const idSeq = useRef(0);
  const nextId = (prefix: string) => {
    idSeq.current += 1;
    return `${prefix}-${idSeq.current}`;
  };

  const started = thread.length > 0;
  const activeDraft = [...thread]
    .reverse()
    .find((t): t is DraftMessage => t.kind === "draft");

  useEffect(() => {
    if (!started) return;
    const t = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 50);
    return () => clearTimeout(t);
  }, [thread, pending, error, started]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;

    setError(null);
    const userMsg: TextMessage = {
      id: nextId("u"),
      kind: "text",
      role: "user",
      content: content.slice(0, 500),
    };
    const withoutDraft = thread.filter((t) => t.kind !== "draft");
    const nextThread = [...withoutDraft, userMsg].slice(-40);
    setThread(nextThread);
    setInput("");
    setPending(true);

    const history = nextThread
      .filter((t): t is TextMessage => t.kind === "text")
      .map(({ role, content: body }) => ({ role, content: body }))
      .slice(-20);

    try {
      const res = await askAssistant({ messages: history });
      const items: ThreadItem[] = [
        {
          id: nextId("a"),
          kind: "text",
          role: "assistant",
          content: res.reply,
        },
      ];
      const draft = res.actions?.find((a) => a.type === "create_game_draft");
      if (draft) {
        items.push({ id: nextId("d"), kind: "draft", action: draft });
      }
      setThread((prev) => [...prev, ...items]);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível falar com o assistente.",
      );
    } finally {
      setPending(false);
    }
  }

  async function onConfirmDraft(draftId: string, action: CreateGameDraftAction) {
    if (action.missingFields.length > 0) return;
    const inputGame = draftToCreateInput(action.payload);
    if (!inputGame) {
      setError("Faltam dados no rascunho. Usa Editar para completar.");
      return;
    }
    const startsMs = Date.parse(inputGame.startsAt);
    const nowMs = Date.parse(new Date().toISOString());
    if (startsMs <= nowMs) {
      setError("A data do jogo já passou. Usa Editar para escolher outra.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const game = await createGame(inputGame);
      setThread((prev) =>
        prev.map((t) =>
          t.kind === "draft" && t.id === draftId
            ? {
                id: nextId("s"),
                kind: "success" as const,
                gameId: game.id,
                title: game.title,
                startsAt: game.startsAt,
              }
            : t,
        ),
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Não foi possível criar o jogo.",
      );
    } finally {
      setCreating(false);
    }
  }

  function onEditDraft(action: CreateGameDraftAction) {
    setPendingDraft(action.payload);
    router.push("/games");
  }

  const canCreate =
    Boolean(activeDraft) &&
    (activeDraft?.action.missingFields.length ?? 1) === 0 &&
    !creating;

  return (
    <KeyboardAvoidingView
      style={[s.root, { backgroundColor: c.canvas }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      {!started ? (
        <View style={s.empty}>
          <Text style={s.intro}>
            Estatísticas, jogos, campos ou um rascunho — em linguagem simples.
          </Text>
          <View style={s.chips}>
            {EXAMPLES.map((q) => (
              <Pressable
                key={q}
                disabled={pending}
                onPress={() => void send(q)}
                style={s.chip}
                accessibilityRole="button"
              >
                <Text style={s.chipText}>{q}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <FlatList
          ref={(node) => {
            listRef.current = node;
          }}
          style={{ flex: 1 }}
          contentContainerStyle={s.listContent}
          data={thread}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={
            pending ? (
              <View style={[s.bubble, s.bubbleAssistant]}>
                <ActivityIndicator color={c.brand} />
                <Text style={s.typing}>A pensar…</Text>
              </View>
            ) : (
              <View />
            )
          }
          renderItem={({ item }) => {
            if (item.kind === "text") {
              return (
                <View
                  style={[
                    s.bubble,
                    item.role === "user" ? s.bubbleUser : s.bubbleAssistant,
                  ]}
                >
                  <Text
                    style={
                      item.role === "user"
                        ? s.bubbleUserText
                        : s.bubbleAssistantText
                    }
                  >
                    {plainText(item.content)}
                  </Text>
                </View>
              );
            }
            if (item.kind === "draft") {
              return (
                <DraftCard
                  action={item.action}
                  canCreate={canCreate && activeDraft?.id === item.id}
                  creating={creating}
                  pending={pending}
                  onConfirm={() => void onConfirmDraft(item.id, item.action)}
                  onEdit={() => onEditDraft(item.action)}
                  onCancel={() =>
                    setThread((prev) =>
                      prev.filter((t) => !(t.kind === "draft" && t.id === item.id)),
                    )
                  }
                  onPickVenue={(venueId, venueName) =>
                    setThread((prev) =>
                      prev.map((t) =>
                        t.kind === "draft" && t.id === item.id
                          ? {
                              ...t,
                              action: {
                                ...t.action,
                                needsVenue: false,
                                venueOptions: undefined,
                                payload: {
                                  ...t.action.payload,
                                  venueId,
                                  venueName,
                                  location:
                                    t.action.payload.location || venueName,
                                },
                              },
                            }
                          : t,
                      ),
                    )
                  }
                />
              );
            }
            const when = formatWhen(item.startsAt);
            return (
              <View style={s.successCard}>
                <Text style={s.draftTitle}>Jogo criado</Text>
                <Text style={s.draftLine}>{item.title}</Text>
                <Text style={s.draftLine}>
                  {when.weekday}, {when.date} · {when.hour}
                </Text>
                <Button
                  label="Abrir jogo"
                  onPress={() =>
                    router.push({
                      pathname: "/games/[id]",
                      params: { id: item.gameId },
                    })
                  }
                />
              </View>
            );
          }}
        />
      )}

      {error ? (
        <View style={s.errorWrap}>
          <Notice tone="danger" text={error} />
        </View>
      ) : null}

      <View style={[s.composer, { borderTopColor: c.line, backgroundColor: c.surface }]}>
        <TextInput
          value={input}
          onChangeText={(t) => setInput(t.slice(0, 500))}
          placeholder="Escreve a tua pergunta…"
          placeholderTextColor={c.muted}
          editable={!pending}
          multiline
          maxLength={500}
          style={[s.input, { color: c.ink, borderColor: c.line, backgroundColor: c.canvas }]}
        />
        <Button
          label={pending ? "A enviar…" : "Enviar"}
          onPress={() => void send(input)}
          disabled={pending || !input.trim()}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

function DraftCard({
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
  root: { flex: 1 },
  empty: { flex: 1, padding: 16, gap: 12, justifyContent: "flex-end" as const },
  intro: { fontSize: 15, color: c.muted, lineHeight: 22 },
  chips: { gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  chipText: { color: c.ink, fontSize: 14 },
  listContent: { padding: 16, paddingBottom: 12, gap: 10 },
  bubble: {
    maxWidth: "92%" as const,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 4,
  },
  bubbleUser: {
    alignSelf: "flex-end" as const,
    backgroundColor: c.brand,
  },
  bubbleAssistant: {
    alignSelf: "flex-start" as const,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  bubbleUserText: { color: c.brandInk, fontSize: 15, lineHeight: 21 },
  bubbleAssistantText: { color: c.ink, fontSize: 15, lineHeight: 21 },
  typing: { color: c.muted, fontSize: 14 },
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
  successCard: {
    alignSelf: "flex-start" as const,
    width: "100%" as const,
    maxWidth: 420,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.brand,
    padding: 14,
    gap: 6,
    marginBottom: 4,
  },
  draftTitle: { fontSize: 17, fontWeight: "700" as const, color: c.ink, marginBottom: 6 },
  draftLine: { fontSize: 14, color: c.muted, marginBottom: 2 },
  warn: { fontSize: 14, color: c.warn, marginTop: 8 },
  hint: { fontSize: 14, color: c.muted, marginTop: 6 },
  venuePick: { gap: 8, marginTop: 10 },
  draftActions: { gap: 8, marginTop: 12 },
  errorWrap: { paddingHorizontal: 16, paddingBottom: 8 },
  composer: {
    borderTopWidth: 1,
    padding: 12,
    gap: 10,
  },
  input: {
    minHeight: 48,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
});
