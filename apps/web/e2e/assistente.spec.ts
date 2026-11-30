import { test, expect } from "@playwright/test";
import { register } from "./helpers";

/** Próxima sexta 21:00 Europe/Lisbon em ISO UTC. */
function nextFriday21LisbonIso(from = new Date()): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Lisbon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(from).map((p) => [p.type, p.value]),
  );
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    parts.weekday!,
  );
  let delta = (5 - wd + 7) % 7;
  if (delta === 0) {
    const minutesNow = Number(parts.hour) * 60 + Number(parts.minute);
    if (minutesNow >= 21 * 60) delta = 7;
  }
  const [y, m, d] = parts.year && parts.month && parts.day
    ? [Number(parts.year), Number(parts.month), Number(parts.day)]
    : [from.getUTCFullYear(), from.getUTCMonth() + 1, from.getUTCDate()];
  const utc = Date.UTC(y, m - 1, d + delta);
  const date = new Date(utc);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  // 21:00 Lisbon: inverno = Z, verão = Z-1h → usar Date com fuso via offset do dia.
  const probe = new Date(`${yyyy}-${mm}-${dd}T12:00:00Z`);
  const noonParts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Lisbon",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(probe)
      .map((p) => [p.type, p.value]),
  );
  const offsetHours = Number(noonParts.hour) - 12;
  const utcHour = 21 - offsetHours;
  return new Date(
    Date.UTC(yyyy, Number(mm) - 1, Number(dd), utcHour, 0, 0),
  ).toISOString();
}

test("assistente: cartão de rascunho com resposta simulada", async ({ page }) => {
  const startsAt = nextFriday21LisbonIso();
  const payload = {
    title: "Futebol sexta 21h",
    location: "Romariz",
    startsAt,
    slots: 10,
    subs: 2,
    totalPriceCents: 0,
    sport: "football",
    venueId: null,
    groupId: null,
  };

  await page.route("**/api/ai/assistant", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        reply: "Preparei o rascunho, confirma abaixo.",
        actions: [
          {
            type: "create_game_draft",
            payload,
            missingFields: [],
          },
        ],
      }),
    });
  });

  let createdBody: unknown = null;
  await page.route("**/api/games", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    createdBody = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        ...payload,
        organizerId: "u1",
        inviteCode: "abcdef123456",
        status: "open",
        createdAt: new Date().toISOString(),
        groupName: null,
        scoreA: null,
        scoreB: null,
        summary: null,
      }),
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
  await create.click();
  await expect(page.getByTestId("assistant-success-card")).toBeVisible();
  await expect(page.getByText("Jogo criado")).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir jogo" })).toBeVisible();
  expect(createdBody).toEqual({
    title: payload.title,
    location: payload.location,
    startsAt: payload.startsAt,
    slots: payload.slots,
    subs: payload.subs,
    totalPriceCents: payload.totalPriceCents,
    sport: payload.sport,
    venueId: null,
    groupId: null,
  });
});

test("assistente: Editar abre Novo jogo com o rascunho", async ({ page }) => {
  const startsAt = nextFriday21LisbonIso();
  const payload = {
    title: "Futebol sexta 21h",
    location: "Romariz",
    startsAt,
    slots: 10,
    subs: 2,
    totalPriceCents: 0,
    sport: "football",
    venueId: null,
    groupId: null,
  };

  await page.route("**/api/ai/assistant", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        reply: "Preparei o rascunho, confirma abaixo.",
        actions: [
          {
            type: "create_game_draft",
            payload,
            missingFields: [],
          },
        ],
      }),
    });
  });

  await register(page, "AssistenteEdit");
  await page.goto("/assistente");
  await page.getByPlaceholder("Escreve a tua pergunta…").fill(
    "Marca um jogo sexta às 21h em Romariz para 10",
  );
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByTestId("assistant-draft-card")).toBeVisible();
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page).toHaveURL(/\/games/);
  await expect(page.getByPlaceholder("Título")).toHaveValue("Futebol sexta 21h");
  await expect(page.getByPlaceholder("Local")).toHaveValue("Romariz");
  await expect(page.getByRole("spinbutton", { name: "Vagas" })).toHaveValue("10");
});
