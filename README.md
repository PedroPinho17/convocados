# Convocados

**English** · [Português](README.pt.md)

Organise weekly pickup games with your group: football, futsal, padel, tennis, basketball and volleyball.
Create a game, share one link, and everyone confirms. Convocados handles the slots, the waiting list, balanced
teams and who has paid.

[![CI](https://github.com/PedroPinho17/convocados/actions/workflows/ci.yml/badge.svg)](https://github.com/PedroPinho17/convocados/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-monorepo-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-API-E0234E?logo=nestjs&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-React%20Native-000020?logo=expo&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-real%20time-010101?logo=socketdotio&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-browser%20tests-2EAD33?logo=playwright&logoColor=white)

<p align="center">
  <img src="docs/media/demo.gif" alt="Demo of a padel game: on the right, a player opens the invite on a phone and takes the last of 4 slots; on the left, the organiser's list updates by itself to 4/4, the organiser makes two teams of two and marks the player as paid, and the phone shows 'paid' straight away" width="900">
</p>
<p align="center"><sub>A padel game: organiser on a computer (left) and a player on a phone (right), updating in real time ·
<a href="docs/media/demo.mp4">full-quality video (.mp4)</a> · all names are fictional; the interface is in Portuguese</sub></p>

## Try it

**[convocados-web.onrender.com](https://convocados-web.onrender.com)**

**[Download for Android](https://github.com/PedroPinho17/convocados/releases/latest/download/convocados.apk)** (Android 8+; iPhone users use the web app)

1. Create an account and a game.
2. Open the game's invite link in another browser (or on your phone) and confirm with a second account.
3. Watch both screens: the list, the teams and the payments update without refreshing.

API: [convocados-api.onrender.com/health](https://convocados-api.onrender.com/health).
Both run on Render's free plan, so the first request after a quiet period can take about a minute while the
servers wake up.

## Screenshots

| Light | Dark |
|---|---|
| ![My games: football, volleyball, padel, tennis and basketball, with the groups shortcut and the new game form (by hand, paste or by voice)](docs/media/games-desktop.png) | ![My games in dark mode](docs/media/games-desktop-dark.png) |
| ![A group game with 9 of 10 players confirmed, payments, invite QR code and attendance forecast](docs/media/game-desktop.png) | ![The same game in dark mode](docs/media/game-desktop-dark.png) |
| ![Group page with the “Melhor horário e campo” card: Thursday at 21:00, 95% fill rate, at Pavilhão Municipal de Arrifana, and a “Criar jogo neste horário” button](docs/media/group-desktop.png) | ![The group page in dark mode](docs/media/group-desktop-dark.png) |
| <img src="docs/media/games-mobile.png" alt="My games on a phone" width="300"> | <img src="docs/media/games-mobile-dark.png" alt="My games on a phone, dark mode" width="300"> |
| <img src="docs/media/game-mobile.png" alt="The game on a phone" width="300"> | <img src="docs/media/game-mobile-dark.png" alt="The game on a phone, dark mode" width="300"> |
| <img src="docs/media/group-mobile.png" alt="The group's best time and venue on a phone" width="300"> | <img src="docs/media/group-mobile-dark.png" alt="The group's best time and venue on a phone, dark mode" width="300"> |

| Assistente | Create a game by voice |
|---|---|
| ![Assistente: the request “Marca um jogo sexta às 21h no pavilhão de Arrifana, somos 10, 40 euros” and the draft card with day, time, venue, group, slots and cost, ready to confirm](docs/media/assistant-desktop.png) | ![The “Por voz” tab of the new game form: the editable transcript of the recording and the “Criar rascunho” button](docs/media/voice-desktop.png) |

![Homepage](docs/media/home.png)

## What it does

- **Invite by link or QR code.** The link opens the web app, so people without the app can still join.
- **Confirm and leave, with an automatic waiting list.** When someone leaves, the first person waiting moves up
  and gets a notification.
- **Live updates.** Every open screen shows the same list as soon as someone confirms or leaves.
- **Balanced teams in one click.** Players rate each other from 1 to 5 in private; the organiser generates two
  teams with the closest possible strength (see below).
- **Payments.** The pitch cost is split between the confirmed players; the organiser marks who paid and sees
  what is missing.
- **Groups.** A group is the same people every week. Games in a group show up for every member, and a new game
  notifies them all.
- **Reminders and notifications** on Android (push for events, local notifications for reminders before the game).
- **Venue search** from OpenStreetMap data, or type the place by hand.
- **Paste the WhatsApp message** ("Thursday 9pm at the sports hall, 10 of us, 30€") and the form fills itself.
  If the AI is unavailable, the normal form is always there.
- **Account basics:** password reset by email, delete account, privacy page.
- **Player profile.** Preferred position and foot, city, bio, and stats from games already played
  (games played/organised, average rating after kick-off, last five games). Edit yours at `/profile`;
  open someone else’s from a game’s player list at `/players/[id]` (public-safe: no email).

### Profile

Each player has an optional profile on top of the existing account name: preferred pitch position
(GK / DEF / MID / FWD / ANY), preferred foot, city and a short bio. Stats are computed from
participations and ratings that already exist — no duplicated data. The public profile never
exposes email or other private fields.

### AI features

Free-tier Groq (same daily quota as paste-to-form): after the organiser records the A–B score,
they can generate a short pt-PT match chronicle once (or again, counting against the quota),
then copy or share it on WhatsApp. Separately, a lightweight logistic model in the API predicts
show-up for confirmed players from history (show-up rate, lead time, weekday, hour, group games)
and flags when the expected turnout may not fill the slots.

### AI assistant (tool calling)

**Pergunta ao Convocados** (`POST /ai/assistant`, web `/assistente`, mobile Assistente screen) uses the
same Groq free-tier model (`llama-3.3-70b-versatile`), API key, daily quota and rate limits as paste-to-form.
The model may call these tools (each runs as the signed-in user and reuses existing services/permission checks):

- `get_my_stats` — games played, W/D/L, team goals when known, show-up rate
- `list_my_games` — upcoming or past games
- `get_game_details` — players, teams, result; payment flags only for the organiser
- `who_has_not_paid` — organiser only
- `find_venues` — venue search by query/city
- `draft_game` — returns a `create_game_draft` action only; never creates the game (client confirms via the normal create endpoint)
- `get_group_best_slot` — best weekday/time and venue for a group from past fill rates; takes the group name as the user says it (matched only among their own groups) or its id (members only; no invented data)

Safety: at most 4 tool calls per request; tool arguments validated with Zod; no emails, tokens or other users’
private data are sent to the LLM; answers in pt-PT (or English if the user writes in English). Tool names and
latency are logged, never message contents.

### Best day, time and venue

`GET /groups/:id/best-slot` (group members only: 403 for non-members, 404 for a missing group) groups
past, non-cancelled games by weekday and exact local time (`HH:MM`, Europe/Lisbon) and counts only
confirmed players. Ranking: a slot with at least 2 games always comes before a one-off, so a single
game at 100% never beats a weekly game at 95%; then average fill rate (confirmed / slots), games played
and recency. Venues are ranked the same way, and only games linked to a venue (`venueId`) count.
It returns the top day/time (e.g. “Quinta-feira às 21:30”), the best venue and up to three slot options.
Fewer than 3 past games → `enoughData: false` and null suggestions. Pure SQL/stats — no LLM cost.
The Assistente tool `get_group_best_slot` reuses the same service. Web and mobile group pages show a
“Melhor horário e campo” card with “Criar jogo neste horário”, which pre-fills NewGame with the next
occurrence of that weekday and time (always in the future, DST-safe) and the best venue.

### Create a game by voice

On web (`/assistente` and the create-game screen) and mobile (Assistente / Novo jogo → Por voz), you can
record a short clip (the client stops at 60 s; the API accepts at most 3 MB, about 60 s of voice). The flow is:

1. `POST /ai/transcribe` — multipart `audio` (one file; webm/ogg/m4a/mp3/wav) → Groq Whisper
   (`whisper-large-v3-turbo`, language `pt`) → `{ text }`. Same auth, daily quota and 10/min throttle as the
   assistant. Larger uploads get a 413 in Portuguese. Audio and full transcripts are never logged.
2. Edit the transcript if needed.
3. `POST /ai/parse-game` — body `{ text, groupId? }` reuses the assistant `draft_game` path (relative dates via
   `resolveRelativeWhen` in Europe/Lisbon, venue/group matching) and returns a `create_game_draft` action for
   the existing draft card. Missing fields stay empty; nothing is invented. A `groupId` is checked (404/403)
   before any quota is spent or Groq is called. If the model fails, the endpoint returns 502 instead of an empty draft.
4. Confirm with the normal `POST /games` create flow, or **Editar** to open the draft in the manual form.

A game by voice uses **2** AI requests from the daily quota (`AI_DAILY_LIMIT`): one to transcribe and one to
draft. Both endpoints send the requests left today in the `X-AI-Remaining` header, and the apps show it.
Without `GROQ_API_KEY`, both endpoints return the same friendly “IA não está ligada” message as the assistant.

### Player ratings (Elo)

When the organiser saves a match result (`PATCH /games/:id/result`) and teams A/B exist, each
player’s competitive Elo (default 1000, per sport) is updated in the same transaction: team rating
is the mean of its players, expected score uses the classic 400-scale formula, K is 32 for the
first 10 counted games then 20, with an optional goal-difference multiplier capped at 1.5.
Editing a result reverts the previous deltas for that game before applying the new ones
(`player_rating` + `rating_history`). `GET /users/:id/rating-history?sport=` returns public-safe
numbers and dates for the profile chart.

### Balanced teams

Team skill blends Elo (mapped to the 1–5 scale) with the Bayesian peer average
(`(sum + prior×3) / (count + 3)`); with fewer than 5 counted Elo games the blend leans on
Bayesian strength. The organiser’s “Gerar equipas equilibradas” runs a snake draft, then local
search (swaps) to minimise the strength gap; preferred positions (at most one GK per team, spread
DEF/MID/FWD) are soft preferences only. “Gerar outra vez” uses a new seed for a different but still
balanced split. Everyone in the game room sees the result in real time.

Android app via Expo; iPhone users use the web app (no App Store fee).

## Technical highlights

- **No overbooking under concurrency.** Confirming locks the game row (`SELECT … FOR UPDATE`) inside a
  transaction, counts the confirmed players and decides between "confirmed" and "waiting". An end-to-end test
  fires 20 confirmations in parallel against a real Postgres and checks that the slots are never exceeded.
- **Waiting list order is preserved** after people leave (position is `MAX(position) + 1`, not a count), with
  a regression test.
- **Same-site cookies across two domains.** The web and the API run on different Render domains, so the web
  talks to the API through its own `/api/*` proxy and the session cookie stays first-party. The real-time socket
  connects directly with a short-lived signed token.
- **Rate limits per person behind the proxy.** Login allows 10 attempts per minute per IP (registration 30);
  the proxy forwards the client IP with a shared secret, so a spoofed header cannot bypass the limit.
- **Reminders as local notifications.** The free API host sleeps, so a server cron could miss the time;
  reminders are scheduled on the phone and rescheduled when the app opens. Server push is only for events.
- **AI that cannot break the app.** The pasted message goes to Groq with a Zod schema; each field is validated
  on its own, with a daily quota of 10 requests per user, a 15-second timeout and a manual form as fallback.
- **Tested in CI on every push:** lint, typecheck, unit and component tests (shared, API, web, mobile),
  API end-to-end tests against Postgres, a migrations-vs-entities check, and browser tests with Playwright
  running the web and the API on different sites, like production.

## Stack

| Part | Technology |
|---|---|
| Mobile | Expo, React Native, Expo Router, Expo Notifications |
| Web | Next.js 16, React 19, Tailwind CSS 4 |
| API and real time | NestJS, Socket.IO, TypeORM |
| Database | PostgreSQL |
| Shared | TypeScript types and Zod schemas (`packages/shared`), entities (`packages/db`) |
| AI | Groq (`llama-3.3-70b-versatile`) |
| Email | Resend |
| Monorepo and CI | pnpm, Turborepo, GitHub Actions |
| Tests | Vitest, Jest (mobile), Supertest, Playwright |
| Hosting | Render (web, API and Postgres) |

```
convocados/
├── apps/
│   ├── api/        NestJS API: REST, Socket.IO, AI, push
│   ├── web/        Next.js web app (invites, iPhone users)
│   └── mobile/     Expo app (Android and iOS)
├── packages/
│   ├── shared/     types, Zod schemas and shared logic (prices, sports)
│   └── db/         TypeORM entities
└── docker-compose.yml   local PostgreSQL
```

The web and the mobile app never talk to the database or the AI directly: everything goes through the API,
and the keys stay on the server.

## Run it locally

Requirements: Node.js 22+, pnpm 12, Docker.

```bash
pnpm install
cp .env.example .env                       # API settings (database, ports)
cp apps/web/.env.example apps/web/.env.local
cp apps/mobile/.env.example apps/mobile/.env   # use your computer's local IP, not localhost
pnpm db:up                                 # PostgreSQL on port 5435
pnpm dev                                   # API on :3001 and web on :3000 (migrations run on start)
```

Mobile (Expo Go or a development build), in another terminal:

```bash
pnpm mobile
```

Optional: `GROQ_API_KEY` in `.env` enables paste-a-message, create-by-voice and the assistant; `RESEND_API_KEY` sends password
reset emails (without it, the link is printed in the API log), and
`pnpm --filter api venues:import` loads venues from OpenStreetMap for an area.

## Tests

```bash
pnpm lint && pnpm typecheck
pnpm test             # unit and component tests
pnpm test:e2e         # API end-to-end tests (needs pnpm db:up)
pnpm test:browser     # Playwright: web + API + Postgres
```

## Status

The web app and the API are online and in use. Next: the Android APK on GitHub Releases and a few weeks of
use with a real group.

Venue data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
