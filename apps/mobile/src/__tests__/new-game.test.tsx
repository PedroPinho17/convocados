import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { CreateGameInput } from "@convocados/shared";
import { NewGame } from "../components/new-game";
import { parseGameText } from "../lib/api";

jest.mock("../lib/api", () => {
  class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  return { ApiError, parseGameText: jest.fn() };
});

// O fluxo de voz tem testes próprios; aqui só interessa o que o NewGame faz com o Editar.
jest.mock("../components/voice-game-flow", () => {
  const { Pressable, Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    VoiceGameFlow: ({ onEdit }: { onEdit?: (d: object) => void }) => (
      <Pressable
        onPress={() => onEdit?.({ title: "Futebolada por voz", location: "Arrifana", slots: 10 })}
      >
        <Text>Editar rascunho de voz</Text>
      </Pressable>
    ),
  };
});

const mockParse = jest.mocked(parseGameText);
const onCreate = jest.fn(async (_input: CreateGameInput) => undefined);

beforeEach(() => {
  jest.clearAllMocks();
});

const tab = (name: string) => screen.getByRole("tab", { name });

describe("NewGame (app): modos", () => {
  it("abre em 'À mão'; a mensagem só aparece no outro modo", async () => {
    await render(<NewGame onCreate={onCreate} />);
    expect(tab("À mão").props.accessibilityState?.selected).toBe(true);
    expect(screen.getByPlaceholderText("Título")).toBeTruthy();
    expect(screen.queryByLabelText("Mensagem do grupo")).toBeNull();

    await fireEvent.press(tab("Colar"));
    expect(screen.getByLabelText("Mensagem do grupo")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Título")).toBeNull();
  });

  it("a IA preenche e volta ao formulário para rever", async () => {
    mockParse.mockResolvedValue({
      action: {
        type: "create_game_draft",
        payload: { title: "Futebolada de quinta", location: "Romariz", slots: 12 },
        missingFields: [],
      },
      remainingToday: 7,
    });
    await render(<NewGame onCreate={onCreate} />);
    await fireEvent.press(tab("Colar"));
    await fireEvent.changeText(
      screen.getByLabelText("Mensagem do grupo"),
      "Quinta 21h no Romariz, 12 jogadores",
    );
    await fireEvent.press(screen.getByText("Preencher com IA"));

    expect(mockParse).toHaveBeenCalledWith({
      text: "Quinta 21h no Romariz, 12 jogadores",
    });
    expect(await screen.findByDisplayValue("Futebolada de quinta")).toBeTruthy();
    expect(screen.getByDisplayValue("Romariz")).toBeTruthy();
    expect(screen.getByDisplayValue("12")).toBeTruthy();
    expect(screen.getByText(/preencheu o formulário/i)).toBeTruthy();
    expect(screen.getByText(/Restam 7 pedidos de IA hoje\./)).toBeTruthy();
    expect(tab("À mão").props.accessibilityState?.selected).toBe(true);
  });

  it("por voz → Editar: preenche o formulário 'À mão' no mesmo ecrã", async () => {
    await render(<NewGame onCreate={onCreate} />);
    await fireEvent.press(tab("Por voz"));
    await fireEvent.press(screen.getByText("Editar rascunho de voz"));

    expect(await screen.findByDisplayValue("Futebolada por voz")).toBeTruthy();
    expect(screen.getByDisplayValue("Arrifana")).toBeTruthy();
    expect(screen.getByText(/Rascunho por voz/)).toBeTruthy();
    expect(tab("À mão").props.accessibilityState?.selected).toBe(true);
  });

  it("se a IA falhar, fica no modo de colar com o erro", async () => {
    const { ApiError } = jest.requireMock<{
      ApiError: new (m: string, s: number) => Error;
    }>("../lib/api");
    mockParse.mockRejectedValue(
      new ApiError("Já usaste os 10 pedidos de IA de hoje.", 429),
    );
    await render(<NewGame onCreate={onCreate} />);
    await fireEvent.press(tab("Colar"));
    await fireEvent.changeText(
      screen.getByLabelText("Mensagem do grupo"),
      "Quinta 21h no Romariz",
    );
    await fireEvent.press(screen.getByText("Preencher com IA"));

    expect(
      await screen.findByText("Já usaste os 10 pedidos de IA de hoje."),
    ).toBeTruthy();
    expect(tab("Colar").props.accessibilityState?.selected).toBe(true);
  });
});
