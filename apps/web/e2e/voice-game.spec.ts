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
  const [y, m, d] =
    parts.year && parts.month && parts.day
      ? [Number(parts.year), Number(parts.month), Number(parts.day)]
      : [from.getUTCFullYear(), from.getUTCMonth() + 1, from.getUTCDate()];
  const utc = Date.UTC(y, m - 1, d + delta);
  const date = new Date(utc);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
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

test("voz: transcrição → cartão de rascunho (endpoints simulados)", async ({
  page,
}) => {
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

  await page.addInitScript(() => {
    class FakeMediaRecorder {
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((ev: BlobEvent) => void) | null = null;
      onstop: (() => void) | null = null;
      static isTypeSupported() {
        return true;
      }
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        const blob = new Blob([new Uint8Array(400).fill(1)], {
          type: "audio/webm",
        });
        this.ondataavailable?.(
          new BlobEvent("dataavailable", { data: blob }),
        );
        this.onstop?.();
      }
    }
    // @ts-expect-error stub
    window.MediaRecorder = FakeMediaRecorder;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop() {} }],
        }),
      },
    });
  });

  await page.route("**/api/ai/transcribe", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        text: "Marca um jogo sexta às 21h no Romariz, somos 10",
      }),
    });
  });

  await page.route("**/api/ai/parse-game", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    const body = route.request().postDataJSON() as { text?: string };
    expect(body.text).toMatch(/Romariz/);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        type: "create_game_draft",
        payload,
        missingFields: [],
      }),
    });
  });

  await register(page, "Voz");
  await page.goto("/assistente");

  await page.getByTestId("voice-record").click();
  await expect(page.getByTestId("voice-stop")).toBeVisible();
  await page.getByTestId("voice-stop").click();

  await expect(page.getByTestId("voice-transcript")).toBeVisible();
  await expect(page.getByTestId("voice-transcript")).toHaveValue(
    /Romariz/,
  );

  await page.getByTestId("voice-parse").click();
  await expect(page.getByTestId("assistant-draft-card")).toBeVisible();
  await expect(page.getByTestId("assistant-draft-card")).toContainText(
    "Romariz",
  );
  await expect(page.getByTestId("assistant-draft-create")).toBeEnabled();
});
