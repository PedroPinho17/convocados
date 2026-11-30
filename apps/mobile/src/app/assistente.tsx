import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
  type AssistantAction,
  type AssistantMessageInput,
  type CreateGameInput,
  type ParsedGameDraft,
} from "@convocados/shared";
import { ApiError, askAssistant, createGame } from "../lib/api";
import { Button, Card, Notice } from "../components/ui";
import { radius, usePalette, useThemedStyles, type Palette } from "../lib/theme";

type ChatMessage = AssistantMessageInput & { id: string };

const EXAMPLES = [
  "Como estão as minhas estatísticas este mês?",
  "Quais são os meus próximos jogos?",
  "Procura um pavilhão no Porto",
  "Cria um jogo para quinta às 21h no pavilhão, somos 10, 30€",
];

function draftToCreateInput(draft: ParsedGameDraft): CreateGameInput | null {
  const sport = draft.sport ?? "football";
  const parsed = createGameSchema.safeParse({
    title: draft.title,
    location: draft.location,
    startsAt: draft.startsAt,
    slots: draft.slots ?? SPORTS[sport].slots,
    subs: draft.subs ?? SPORTS[sport].subs,
    totalPriceCents: draft.totalPriceCents ?? 3000,
    sport,
    venueId: draft.venueId ?? null,
  });
  return parsed.success ? parsed.data : null;
}

function formatDraftSummary(draft: ParsedGameDraft): string[] {
  const lines: string[] = [];
  if (draft.title) lines.push(`Título: ${draft.title}`);
  if (draft.location) lines.push(`Local: ${draft.location}`);
  if (draft.startsAt) {
    lines.push(
      `Quando: ${new Date(draft.startsAt).toLocaleString("pt-PT", {
        dateStyle: "medium",
        timeStyle: "short",
      })}`,
    );
  }
  if (draft.slots != null) lines.push(`Vagas: ${draft.slots}`);
  if (draft.totalPriceCents != null) {
    lines.push(`Preço: ${(draft.totalPriceCents / 100).toFixed(2)} €`);
  }
  if (draft.sport) lines.push(`Desporto: ${SPORTS[draft.sport].label}`);
  if (draft.notes) lines.push(`Notas: ${draft.notes}`);
  return lines;
}

export default function AssistenteScreen() {
  const s = useThemedStyles(styles);
  const c = usePalette();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftAction, setDraftAction] = useState<AssistantAction | null>(null);
  const [creating, setCreating] = useState(false);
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
  }, [messages, draftAction, pending, error]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;

    setError(null);
    setDraftAction(null);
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
    if (!draftAction || draftAction.type !== "create_game_draft") return;
    const inputGame = draftToCreateInput(draftAction.payload);
    if (!inputGame) {
      setError(
        "Faltam dados no rascunho. Completa o formulário em Jogos ou pede outro rascunho.",
      );
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const game = await createGame(inputGame);
      setDraftAction(null);
      router.push({ pathname: "/games/[id]", params: { id: game.id } });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Não foi possível criar o jogo.",
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <View style={[s.root, { backgroundColor: c.canvas }]}>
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
                  {m.content}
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

        {draftAction?.type === "create_game_draft" ? (
          <Card>
            <Text style={s.draftTitle}>Rascunho de jogo</Text>
            {formatDraftSummary(draftAction.payload).map((line) => (
              <Text key={line} style={s.draftLine}>
                {line}
              </Text>
            ))}
            <View style={s.draftActions}>
              <Button
                label={creating ? "A criar…" : "Criar jogo"}
                onPress={() => void onConfirmDraft()}
                disabled={creating || pending}
                loading={creating}
              />
              <Button
                label="Cancelar"
                variant="secondary"
                onPress={() => setDraftAction(null)}
                disabled={creating}
              />
            </View>
          </Card>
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
    </View>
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
