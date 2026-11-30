import { test, expect } from "@playwright/test";
import { register } from "./helpers";

const DRAFT = {
  reply: "Preparei o rascunho, confirma abaixo.",
  actions: [
    {
      type: "create_game_draft",
      payload: {
        title: "Futebol sexta 21h",
        location: "Romariz",
        startsAt: "2026-12-04T21:00:00.000Z",
        slots: 10,
        subs: 2,
        totalPriceCents: 0,
        sport: "football",
        venueId: null,
      },
      missingFields: [],
    },
  ],
};

test("assistente: cartão de rascunho com resposta simulada", async ({ page }) => {
  await page.route("**/api/ai/assistant", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(DRAFT),
    });
  });

  await register(page, "Assistente");
  await page.goto("/assistente");
  await expect(page.getByRole("heading", { name: "Assistente" })).toBeVisible();

  await page.getByPlaceholder("Escreve a tua pergunta…").fill(
    "Marca um jogo sexta às 21h em Romariz para 10",
  );
  await page.getByRole("button", { name: "Enviar" }).click();

  await expect(page.getByText("Preparei o rascunho, confirma abaixo.")).toBeVisible();
  const card = page.getByTestId("assistant-draft-card");
  await expect(card).toBeVisible();
  await expect(card.getByText("Futebol sexta 21h")).toBeVisible();
  await expect(card.getByText("Romariz")).toBeVisible();
  await expect(card.getByText(/sexta-feira,/i)).toBeVisible();
  await expect(card.getByText("Vagas:")).toBeVisible();
  await expect(card.getByText("Suplentes:")).toBeVisible();
  await expect(card.getByText("Custo total:")).toBeVisible();
  await expect(card.getByText("Custo por pessoa:")).toBeVisible();

  const create = page.getByTestId("assistant-draft-create");
  await expect(create).toBeEnabled();
  await expect(page.getByRole("button", { name: "Editar" })).toBeVisible();
});
