import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateGameDraftAction } from "@convocados/shared";
import { VoiceGameFlow } from "./voice-game-flow";

const api = vi.hoisted(() => ({
  transcribeAudio: vi.fn(),
  parseGameText: vi.fn(),
  createGame: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/** MediaRecorder mínimo: stop() entrega o "áudio" e chama onstop, como no browser. */
class FakeRecorder {
  static isTypeSupported = () => true;
  static chunk: Blob = new Blob([new Uint8Array(2000)], { type: "audio/webm" });
  state: "inactive" | "recording" = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: FakeRecorder.chunk });
    this.onstop?.();
  }
}

const stopTrack = vi.fn();
const getUserMedia = vi.fn();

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
  vi.clearAllMocks();
  FakeRecorder.chunk = new Blob([new Uint8Array(2000)], { type: "audio/webm" });
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia },
    configurable: true,
  });
});

afterEach(() => vi.unstubAllGlobals());

async function record() {
  await userEvent.click(screen.getByRole("button", { name: "Gravar por voz" }));
  await userEvent.click(await screen.findByRole("button", { name: "Parar" }));
}

describe("VoiceGameFlow (web)", () => {
  it("sem permissão para o microfone: explica como ativar", async () => {
    getUserMedia.mockRejectedValue(new DOMException("negado", "NotAllowedError"));
    render(<VoiceGameFlow />);

    await userEvent.click(screen.getByRole("button", { name: "Gravar por voz" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sem permissão para o microfone",
    );
    expect(api.transcribeAudio).not.toHaveBeenCalled();
  });

  it("cancelar descarta a gravação e liberta o microfone", async () => {
    render(<VoiceGameFlow />);

    await userEvent.click(screen.getByRole("button", { name: "Gravar por voz" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancelar" }));

    expect(api.transcribeAudio).not.toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Gravar por voz" })).toBeInTheDocument();
  });

  it("gravação vazia: pede para gravar outra vez, sem chamar a API", async () => {
    FakeRecorder.chunk = new Blob([new Uint8Array(10)], { type: "audio/webm" });
    render(<VoiceGameFlow />);

    await record();

    expect(await screen.findByRole("alert")).toHaveTextContent("ficou vazia");
    expect(api.transcribeAudio).not.toHaveBeenCalled();
  });

  it("erro de rede na transcrição: mostra a mensagem e deixa gravar outra vez", async () => {
    const { ApiError } = await import("@/lib/api");
    api.transcribeAudio.mockRejectedValue(
      new ApiError("Sem ligação. Confirma a internet e tenta outra vez.", 0),
    );
    render(<VoiceGameFlow />);

    await record();

    expect(await screen.findByRole("alert")).toHaveTextContent("Sem ligação");
    expect(screen.getByRole("button", { name: "Gravar por voz" })).toBeEnabled();
  });

  it("mostra 'A transcrever…', depois a transcrição editável e a quota", async () => {
    let finish!: (v: { text: string; remainingToday: number }) => void;
    api.transcribeAudio.mockReturnValue(new Promise((r) => (finish = r)));
    render(<VoiceGameFlow />);

    await record();
    expect(await screen.findByText("A transcrever…")).toBeInTheDocument();
    expect(api.transcribeAudio).toHaveBeenCalledWith(expect.any(Blob), "voz.webm");

    finish({ text: "  Jogo sexta às 21h no Romariz  ", remainingToday: 5 });
    expect(await screen.findByTestId("voice-transcript")).toHaveValue(
      "Jogo sexta às 21h no Romariz",
    );
    expect(screen.getByTestId("voice-remaining")).toHaveTextContent(
      "Restam 5 pedidos de IA hoje.",
    );
  });

  it("envia o texto editado; se a análise falhar, a transcrição fica", async () => {
    const { ApiError } = await import("@/lib/api");
    api.transcribeAudio.mockResolvedValue({ text: "Jogo sexta às 21h", remainingToday: 5 });
    api.parseGameText.mockRejectedValue(
      new ApiError("A IA falhou a ler o texto. Tenta outra vez ou preenche à mão.", 502),
    );
    render(<VoiceGameFlow groupId="g-1" />);

    await record();
    const box = await screen.findByTestId("voice-transcript");
    await userEvent.type(box, " no Romariz, somos 10");
    await userEvent.click(screen.getByTestId("voice-parse"));

    expect(api.parseGameText).toHaveBeenCalledWith({
      text: "Jogo sexta às 21h no Romariz, somos 10",
      groupId: "g-1",
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("A IA falhou");
    expect(screen.getByTestId("voice-transcript")).toHaveValue(
      "Jogo sexta às 21h no Romariz, somos 10",
    );
  });

  it("Editar com onEdit: entrega o rascunho ao formulário do ecrã", async () => {
    api.transcribeAudio.mockResolvedValue({ text: "Jogo sexta às 21h no Romariz", remainingToday: 5 });
    api.parseGameText.mockResolvedValue({ action: ACTION, remainingToday: 4 });
    const onEdit = vi.fn();
    render(<VoiceGameFlow onEdit={onEdit} />);

    await record();
    await userEvent.click(await screen.findByTestId("voice-parse"));
    await userEvent.click(await screen.findByRole("button", { name: "Editar" }));

    expect(onEdit).toHaveBeenCalledWith(ACTION.payload);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("Editar sem onEdit: guarda o rascunho e abre /games", async () => {
    api.transcribeAudio.mockResolvedValue({ text: "Jogo sexta às 21h no Romariz", remainingToday: 5 });
    api.parseGameText.mockResolvedValue({ action: ACTION, remainingToday: 4 });
    render(<VoiceGameFlow />);

    await record();
    await userEvent.click(await screen.findByTestId("voice-parse"));
    await userEvent.click(await screen.findByRole("button", { name: "Editar" }));

    expect(router.push).toHaveBeenCalledWith("/games");
    expect(JSON.parse(sessionStorage.getItem("convocados:assistant-draft")!)).toEqual(
      ACTION.payload,
    );
  });
});
