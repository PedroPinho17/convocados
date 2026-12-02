import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { CreateGameDraftAction } from "@convocados/shared";
import { VoiceGameFlow } from "../components/voice-game-flow";
import { parseGameText, transcribeAudio } from "../lib/api";

jest.mock("../lib/api", () => {
  class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  return {
    ApiError,
    transcribeAudio: jest.fn(),
    parseGameText: jest.fn(),
    createGame: jest.fn(),
  };
});

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("../lib/pending-draft", () => ({ setPendingDraft: jest.fn() }));

/** Gravador falso: record()/stop() mudam o estado e voltam a desenhar quem o usa. */
jest.mock("expo-audio", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const listeners = new Set<() => void>();
  const state = { isRecording: false };
  const setRecording = (v: boolean) => {
    state.isRecording = v;
    listeners.forEach((l) => l());
  };
  const recorder = {
    uri: "file:///voz.m4a" as string | null,
    prepareToRecordAsync: jest.fn(async () => undefined),
    record: jest.fn(() => setRecording(true)),
    stop: jest.fn(async () => setRecording(false)),
  };
  return {
    RecordingPresets: { HIGH_QUALITY: {} },
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
    setAudioModeAsync: jest.fn(async () => undefined),
    useAudioRecorder: () => recorder,
    useAudioRecorderState: () => {
      const [, force] = React.useReducer((x: number) => x + 1, 0);
      React.useEffect(() => {
        listeners.add(force);
        return () => {
          listeners.delete(force);
        };
      }, []);
      return { isRecording: state.isRecording, durationMillis: 0 };
    },
    __recorder: recorder,
  };
});

const audio = jest.requireMock<{
  requestRecordingPermissionsAsync: jest.Mock<() => Promise<{ granted: boolean }>>;
  __recorder: { uri: string | null; stop: jest.Mock };
}>("expo-audio");
const { ApiError } = jest.requireMock<{
  ApiError: new (m: string, s: number) => Error;
}>("../lib/api");
const { router } = jest.requireMock<{ router: { push: jest.Mock } }>("expo-router");

const mockTranscribe = jest.mocked(transcribeAudio);
const mockParse = jest.mocked(parseGameText);

const ACTION: CreateGameDraftAction = {
  type: "create_game_draft",
  payload: {
    title: "Futebolada de sexta",
    location: "Romariz",
    startsAt: "2099-01-02T21:00:00.000Z",
    slots: 10,
  },
  missingFields: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  audio.__recorder.uri = "file:///voz.m4a";
  audio.requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
});

async function record() {
  await fireEvent.press(screen.getByText("Gravar"));
  await fireEvent.press(await screen.findByText("Parar"));
}

describe("VoiceGameFlow (app)", () => {
  it("sem permissão para o microfone: explica como ativar", async () => {
    audio.requestRecordingPermissionsAsync.mockResolvedValue({ granted: false });
    await render(<VoiceGameFlow />);

    await fireEvent.press(screen.getByText("Gravar"));

    expect(await screen.findByText(/Sem permissão para o microfone/)).toBeTruthy();
    expect(mockTranscribe).not.toHaveBeenCalled();
  });

  it("cancelar descarta a gravação", async () => {
    await render(<VoiceGameFlow />);

    await fireEvent.press(screen.getByText("Gravar"));
    await fireEvent.press(await screen.findByText("Cancelar"));

    expect(audio.__recorder.stop).toHaveBeenCalled();
    expect(await screen.findByText("Gravar")).toBeTruthy();
    expect(mockTranscribe).not.toHaveBeenCalled();
  });

  it("gravação sem ficheiro: pede para gravar outra vez", async () => {
    audio.__recorder.uri = null;
    await render(<VoiceGameFlow />);

    await record();

    expect(await screen.findByText(/ficou vazia/)).toBeTruthy();
    expect(mockTranscribe).not.toHaveBeenCalled();
  });

  it("erro de rede na transcrição: mostra a mensagem", async () => {
    mockTranscribe.mockRejectedValue(
      new ApiError("Sem ligação. Confirma a internet e tenta outra vez.", 0),
    );
    await render(<VoiceGameFlow />);

    await record();

    expect(await screen.findByText(/Sem ligação/)).toBeTruthy();
    expect(screen.getByText("Gravar")).toBeTruthy();
  });

  it("transcrição editável; se a análise falhar, o texto fica", async () => {
    mockTranscribe.mockResolvedValue({ text: "Jogo sexta às 21h", remainingToday: 5 });
    mockParse.mockRejectedValue(
      new ApiError("A IA falhou a ler o texto. Tenta outra vez ou preenche à mão.", 502),
    );
    await render(<VoiceGameFlow groupId="g-1" />);

    await record();
    expect(mockTranscribe).toHaveBeenCalledWith("file:///voz.m4a", "voz.m4a", "audio/m4a");
    expect(await screen.findByText("Restam 5 pedidos de IA hoje.")).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText("Transcrição"),
      "Jogo sexta às 21h no Romariz, somos 10",
    );
    await fireEvent.press(screen.getByText("Criar rascunho"));

    expect(mockParse).toHaveBeenCalledWith({
      text: "Jogo sexta às 21h no Romariz, somos 10",
      groupId: "g-1",
    });
    expect(await screen.findByText(/A IA falhou/)).toBeTruthy();
    expect(screen.getByDisplayValue("Jogo sexta às 21h no Romariz, somos 10")).toBeTruthy();
  });

  it("Editar com onEdit: entrega o rascunho ao formulário do ecrã", async () => {
    mockTranscribe.mockResolvedValue({ text: "Jogo sexta às 21h no Romariz", remainingToday: 5 });
    mockParse.mockResolvedValue({ action: ACTION, remainingToday: 4 });
    const onEdit = jest.fn();
    await render(<VoiceGameFlow onEdit={onEdit} />);

    await record();
    await fireEvent.press(await screen.findByText("Criar rascunho"));
    await fireEvent.press(await screen.findByText("Editar"));

    expect(onEdit).toHaveBeenCalledWith(ACTION.payload);
    expect(router.push).not.toHaveBeenCalled();
  });
});
