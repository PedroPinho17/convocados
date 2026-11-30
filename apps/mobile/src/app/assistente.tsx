import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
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
import { Button, Card, Notice } from "../components/ui";
import { radius, usePalette, useThemedStyles, type Palette } from "../lib/theme";

type ChatMessage = AssistantMessageInput & { id: string };

const EXAMPLES = [
  "Como estão as minhas estatísticas este mês?",
  "Quais são os meus próximos jogos?",
  "Procura um pavilhão no Porto",
  "Marca um jogo sexta às 21h em Romariz para 10",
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
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftAction, setDraftAction] = useState<CreateGameDraftAction | null>(
    null,
  );
  const [creating, setCreating] = useState(false);
  const [createdGameId, setCreatedGameId] = useState<string | null>(null);
  const scrollRef = useRef<{
    scrollTo: (opts: { y: number; animated?: boolean }) => void;
  } | null>(null);
  const endY = useRef(0);
  const idSeq = useRef(0);
  const nextId = (prefix: string) => {
    idSeq.current += 1;
    return `${prefix}-${idSeq.current}`;
  };

  useEffect(() => {
    const t = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, endY.current), animated: true });
    }, 50);
    return () => clearTimeout(t);
  }, [messages, draftAction, pending, error, createdGameId]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;

    setError(null);
    setDraftAction(null);
    setCreatedGameId(null);
    const userMsg: ChatMessage = {
      id: nextId("u"),
      role: "user",
      content: content.slice(0, 500),
    };
    const next = [...messages, userMsg].slice(-20);
    setMessages(next);
    setInput("");
    setPending(true);

    try {
      const res = await askAssistant({
        messages: next.map(({ role, content: body }) => ({ role, content: body })),
      });
      setMessages((prev) => [
        ...prev,
        { id: nextId("a"), role: "assistant", content: res.reply },
      ]);
      const draft = res.actions?.find((a) => a.type === "create_game_draft");
      setDraftAction(draft ?? null);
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

  async function onConfirmDraft() {
    if (!draftAction || draftAction.missingFields.length > 0) return;
    const inputGame = draftToCreateInput(draftAction.payload);
    if (!inputGame) {
      setError("Faltam dados no rascunho. Usa Editar para completar.");
      return;
    }
    if (Date.parse(inputGame.startsAt) <= Date.now()) {
      setError("A data do jogo já passou. Usa Editar para escolher outra.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const game = await createGame(inputGame);
      setDraftAction(null);
      setCreatedGameId(game.id);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Não foi possível criar o jogo.",
      );
    } finally {
      setCreating(false);
    }
  }

  function onEditDraft() {
    if (!draftAction) return;
    setPendingDraft(draftAction.payload);
    router.push("/games");
  }

  const canCreate =
    Boolean(draftAction) &&
    (draftAction?.missingFields.length ?? 1) === 0 &&
    !creating;

  return (
    <KeyboardAvoidingView
      style={[s.root, { backgroundColor: c.canvas }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <ScrollView
        ref={(node) => {
          scrollRef.current = node;
        }}
        style={{ flex: 1 }}
        contentContainerStyle={s.scrollContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={(_w, h) => {
          endY.current = h;
        }}
      >
        {messages.length === 0 ? (
          <View style={s.intro}>
            <Text style={s.title}>Pergunta ao Convocados</Text>
            <Text style={s.subtitle}>
              Estatísticas, jogos, campos ou um rascunho de convocatória.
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
          <View style={s.thread}>
            {messages.map((m) => (
              <View
                key={m.id}
                style={[
                  s.bubble,
                  m.role === "user" ? s.bubbleUser : s.bubbleAssistant,
                ]}
              >
                <Text
                  style={
                    m.role === "user" ? s.bubbleUserText : s.bubbleAssistantText
                  }
                >
                  {plainText(m.content)}
                </Text>
              </View>
            ))}
            {pending ? (
              <View style={[s.bubble, s.bubbleAssistant]}>
                <ActivityIndicator color={c.brand} />
              </View>
            ) : null}
          </View>
        )}

        {createdGameId ? (
          <Card>
            <Text style={s.draftTitle}>Jogo criado.</Text>
            <Button
              label="Abrir jogo"
              onPress={() =>
                router.push({ pathname: "/games/[id]", params: { id: createdGameId } })
              }
            />
          </Card>
        ) : null}

        {draftAction?.type === "create_game_draft" ? (
          <DraftCard
            action={draftAction}
            canCreate={canCreate}
            creating={creating}
            pending={pending}
            onConfirm={() => void onConfirmDraft()}
            onEdit={onEditDraft}
            onCancel={() => setDraftAction(null)}
          />
        ) : null}

        {error ? <Notice tone="danger" text={error} /> : null}
      </ScrollView>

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
          label="Enviar"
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
}: {
  action: CreateGameDraftAction;
  canCreate: boolean;
  creating: boolean;
  pending: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onCancel: () => void;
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

  return (
    <Card>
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
      {action.needsVenue ? (
        <Text style={s.hint}>
          Há vários campos possíveis — escolhe um em Editar.
        </Text>
      ) : null}
      <View style={s.draftActions}>
        <Button
          label={creating ? "A criar…" : "Criar jogo"}
          onPress={onConfirm}
          disabled={!canCreate || pending}
          loading={creating}
        />
        <Button label="Editar" variant="secondary" onPress={onEdit} disabled={creating} />
        <Button label="Cancelar" variant="ghost" onPress={onCancel} disabled={creating} />
      </View>
    </Card>
  );
}

const styles = (c: Palette) => ({
  root: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 24, gap: 16, flexGrow: 1 },
  intro: { gap: 10, marginTop: 8 },
  title: { fontSize: 24, fontWeight: "700" as const, color: c.ink },
  subtitle: { fontSize: 15, color: c.muted, lineHeight: 22 },
  chips: { gap: 8, marginTop: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  chipText: { color: c.ink, fontSize: 14 },
  thread: { gap: 10 },
  bubble: {
    maxWidth: "92%" as const,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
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
  },
  bubbleUserText: { color: c.brandInk, fontSize: 15, lineHeight: 21 },
  bubbleAssistantText: { color: c.ink, fontSize: 15, lineHeight: 21 },
  draftTitle: { fontSize: 17, fontWeight: "700" as const, color: c.ink, marginBottom: 6 },
  draftLine: { fontSize: 14, color: c.muted, marginBottom: 2 },
  warn: { fontSize: 14, color: c.warn, marginTop: 8 },
  hint: { fontSize: 14, color: c.muted, marginTop: 6 },
  draftActions: { gap: 8, marginTop: 12 },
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
