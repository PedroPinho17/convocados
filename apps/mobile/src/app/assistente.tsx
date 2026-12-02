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
  createGameSchema,
  type CreateGameDraftAction,
  type AssistantMessageInput,
  type CreateGameInput,
  type ParsedGameDraft,
} from "@convocados/shared";
import {
  ApiError,
  askAssistant,
  createGame,
  parseGameText,
  transcribeAudio,
} from "../lib/api";
import { setPendingDraft } from "../lib/pending-draft";
import { GameDraftCard } from "../components/game-draft-card";
import { VoiceRecorder } from "../components/voice-recorder";
import { Button, Field, Notice } from "../components/ui";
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
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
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

  async function onVoiceRecorded(uri: string) {
    setError(null);
    setVoiceBusy(true);
    try {
      const { text } = await transcribeAudio(uri, "voz.m4a", "audio/m4a");
      if (!text.trim()) {
        setError("Não conseguimos ouvir nada. Tenta gravar outra vez.");
        return;
      }
      setVoiceTranscript(text.trim());
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "A transcrição falhou. Tenta outra vez.",
      );
    } finally {
      setVoiceBusy(false);
    }
  }

  async function onVoiceParse() {
    const text = voiceTranscript?.trim() ?? "";
    if (text.length < 10 || voiceBusy || pending) return;
    setError(null);
    setVoiceBusy(true);
    const userMsg: TextMessage = {
      id: nextId("u"),
      kind: "text",
      role: "user",
      content: text.slice(0, 500),
    };
    setThread((prev) => [...prev.filter((t) => t.kind !== "draft"), userMsg]);
    try {
      const draft = await parseGameText({ text });
      setThread((prev) => [
        ...prev,
        {
          id: nextId("a"),
          kind: "text",
          role: "assistant",
          content: "Preparei o rascunho, confirma abaixo.",
        },
        { id: nextId("d"), kind: "draft", action: draft },
      ]);
      setVoiceTranscript(null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível analisar o áudio.",
      );
    } finally {
      setVoiceBusy(false);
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
            Também podes criar um jogo por voz.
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
                <GameDraftCard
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

      {voiceTranscript !== null ? (
        <View style={[s.composer, { borderTopColor: c.line, backgroundColor: c.surface }]}>
          <Field
            label="Transcrição"
            multiline
            value={voiceTranscript}
            onChangeText={(t) => setVoiceTranscript(t.slice(0, 4000))}
            editable={!voiceBusy}
          />
          <Button
            label={voiceBusy ? "A analisar…" : "Criar rascunho"}
            onPress={() => void onVoiceParse()}
            loading={voiceBusy}
            disabled={voiceBusy || voiceTranscript.trim().length < 10}
          />
          <Button
            label="Cancelar"
            variant="ghost"
            disabled={voiceBusy}
            onPress={() => setVoiceTranscript(null)}
          />
        </View>
      ) : (
        <View style={[s.composer, { borderTopColor: c.line, backgroundColor: c.surface }]}>
          <TextInput
            value={input}
            onChangeText={(t) => setInput(t.slice(0, 500))}
            placeholder="Escreve a tua pergunta…"
            placeholderTextColor={c.muted}
            editable={!pending && !voiceBusy}
            multiline
            maxLength={500}
            style={[s.input, { color: c.ink, borderColor: c.line, backgroundColor: c.canvas }]}
          />
          {voiceBusy ? (
            <Text style={{ color: c.muted }}>A transcrever…</Text>
          ) : (
            <VoiceRecorder
              disabled={pending || creating}
              onRecorded={(uri) => void onVoiceRecorded(uri)}
              onError={setError}
            />
          )}
          <Button
            label={pending ? "A enviar…" : "Enviar"}
            onPress={() => void send(input)}
            disabled={pending || voiceBusy || !input.trim()}
          />
        </View>
      )}
    </KeyboardAvoidingView>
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
