# Krikbuzz Live

A real-time cricket match centre with AI. Fans watch a live demo match ball by ball, predict each over, chat, and ask questions about the match.

**Live demo:** https://krikbuzz-live-production-ebc3d2fc.up.railway.app/ (match id `demo`)
**Repo:** https://github.com/Ayush-git403/Krikbuzz-Live

## What the app does

A simulated match, Lions vs Hawks (20 overs each), runs forever on the server with one ball every 2.5 seconds. When a game ends, a result is announced and a new game starts, with ball numbers (`seq`) continuing to increase. Every ball is saved, then pushed to all connected fans.

Anyone can watch the match, read the chat and see the leaderboard without an account. Logging in or signing up is needed to predict, send chat messages and ask questions. The app has five tabs:

| Tab | What it does |
|---|---|
| **Feed** | Ball-by-ball feed with a line of AI commentary per ball, and an AI innings summary when an innings ends |
| **Predict** | Pick the runs bucket (`0-5`, `6-10`, `11+`) for the next over |
| **Chat** | Realtime fan chat with rate limit and AI moderation |
| **Ask** | "Ask the match": questions answered from stored data only |
| **Ranks** | Live prediction leaderboard |

A pinned header always shows score, wickets, overs, run rate, the current over's balls and the connection state. When a match ends, a full-screen result appears with fireworks.

## Requirements checklist

| Req | Status | How it is met |
|---|---|---|
| **M1** Auth and roles | Done | Signup and login return a bearer token (JWT). Roles `fan` and `admin` are checked on the server. Signup can never create an admin; the admin is seeded from environment variables. `POST /api/matches/:id/simulate` returns 401 without a token and 403 for fans. |
| **M2** Live feed | Done | Every delivery is stored with a `seq`. The scoreboard is calculated from the stored balls: runs, wickets, overs counting legal balls only (wides and no-balls excluded), and run rate. |
| **M3** Realtime | Done | WebSocket hub at `/ws?matchId=<id>&since=<seq>`. Balls are saved first, then broadcast. A reconnecting client sends its last `seq` and receives every missed ball in order before live ones. |
| **M4** Predictions | Done | Fans predict the next over. The over locks when its first ball is bowled; one prediction per fan per over (a second returns 409). After the over, 10 points for the right bucket and 3 for a neighbouring bucket. The leaderboard updates live. |
| **M5** Fan chat | Done | Realtime chat per match. Rate limit of 5 messages per 10 seconds (HTTP 429). AI moderation blocks abuse with HTTP 422. |
| **M6a** AI commentary | Done | One line per ball from ball data only. It never blocks the feed (see design decisions). |
| **M6b** Ask the match | Done | Answers from stored data, never inventing a number, and refuses what the data cannot answer. |
| **M7** Product quality | Done | Mobile-first responsive layout, loading, empty and error states, keyboard and screen-reader support (see below). |
| **G1** Two instances with Redis | **Not implemented** | The hub and simulator run as a single instance. See "Scaling" for the plan. |
| **G2** AI innings summary | Done | Summary and exactly 3 highlights when an innings ends. |
| **Bonus** PWA, offline scorecard | Done | Installable. Scorecard and feed of the current game stay visible offline. |
| **Bonus** Push notifications, voice | Not implemented | |

Extras: winner celebration with fireworks, a self-healing simulator, and a 50-client load test.

## API contract

| Endpoint | Notes |
|---|---|
| `GET /api/health` | `{ "status": "ok" }` |
| `POST /api/auth/signup`, `POST /api/auth/login` | `{ token, user }` |
| `GET /api/matches` | Match list with current scorecard |
| `GET /api/matches/:id/balls?since=<seq>` | `{ balls: [...] }`, every ball after `seq` |
| `POST /api/matches/:id/predictions` | `{ innings, over, bucket }`; `over` is 1-based |
| `GET /api/matches/:id/leaderboard` | Ranked fans with points |
| `POST /api/matches/:id/chat`, `GET /api/matches/:id/chat` | Send, and recent messages |
| `POST /api/matches/:id/ask` | `{ question }` returns `{ answer }` |
| `GET /api/matches/:id/summary` | Innings summaries of the current game |
| `POST /api/matches/:id/simulate` | Admin only; plays one ball |
| `WS /ws?matchId=demo&since=<seq>` | Messages: `ball` (with `seq` and `commentary`), `leaderboard`, `chat`, `summary`, `result`. Without `since`, only live balls are sent. |

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for the diagrams, data model and trade-offs.

```mermaid
flowchart LR
  Sim[Ball simulator] --> DB[(Postgres)]
  Sim --> Hub[WebSocket hub]
  Hub --> Web[React app]
  Web --> API[Express API]
  API --> DB
  API --> LLM[Groq LLM]
```

- **Backend:** Node 22, TypeScript (run with `tsx`), Express, `ws`, Postgres (Neon).
- **Frontend:** React and Vite, mobile-first. The server serves the built app, so there is one deployment and one URL.
- **LLM:** Groq (`openai/gpt-oss-20b`) for commentary, Ask, moderation and summaries.
- **Data:** `users`, `balls`, `predictions`, `chat`, `summaries`.

## Design decisions

- **Reconnect without gaps:** a socket joins first and queues live balls, replays everything after `since`, then flushes the queue, skipping duplicates by `seq`.
- **Never block the live feed:** balls are saved and sent before anything slow. Commentary is picked from an in-memory pool, innings summaries are generated in the background, and the simulator shares one lock with predictions so an over cannot start while a prediction is being saved.
- **Commentary is grounded:** the LLM writes a pool of lines hourly, using placeholders for player names, and each ball fills in one line. Lines containing digits or details the data lacks (fielders, shot direction, dismissal type) are rejected. A built-in line is used if the LLM is unavailable. This also respects the free LLM quota.
- **Ask never invents numbers:** the LLM only classifies the question into an intent (score, top scorer, wickets, fours, sixes, run rate, last wicket, target, summary, a named player's runs or wickets). Our code calculates every number from stored balls. Anything else, or an unknown player, gets a refusal. Answers cover the current game.
- **Innings summaries are grounded too:** facts are computed from stored balls and the LLM only words them. If the text contains a number that is not in the facts, or fails to produce 3 highlights, a plain summary built from the same facts is used instead.
- **Moderation:** a blocked-word list runs first, then the LLM. If the LLM is unavailable, only the list applies.
- **Predictions:** open for the next over only, which is a reading of the brief. "3 points for the next one" is read as a neighbouring bucket.
- **Self-healing simulator:** if another process writes balls and the sequence conflicts, the simulator re-reads the database and starts a new game.

## Accessibility and UX (M7)

- Mobile-first layout, 44px touch targets, a sticky header and tabs.
- Loading ("Loading balls…"), empty (no chat messages, no points yet) and error states. Errors appear in `role="alert"` and status messages in `role="status"`.
- The scoreboard is an `aria-live` region. All inputs have labels, tabs use `aria-current`, and there is a visible keyboard focus outline.
- Light and dark colour schemes; reduced-motion users get no fireworks animation.
- Automatic reconnect with a visible connection status.

## Run locally

Needs Node 22+ and Postgres (a separate database from production).

    cp .env.example .env      # fill in the values below
    npm install
    npm run build             # builds the web app
    npx tsx --env-file=.env src/server.ts

For development: `npm run dev` in the root and `npm run dev` inside `web`.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `JWT_SECRET` | Secret for signing tokens |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seeds the admin account |
| `GROQ_API_KEY` | LLM key (optional `GROQ_MODEL`) |
| `PORT` | Defaults to 3000 |

## Test logins

| Role | Login |
|---|---|
| Fan | Sign up with any email, or use `fan@demo.krikbuzz.test` / `DemoFan#2026` (create it on the signup screen if it does not exist) |
| Admin | `judge-admin@krikbuzz.test` / `Judge-Admin-2026!` |

These are throwaway demo accounts for judging only. The admin can only call `POST /api/matches/:id/simulate`, which plays one extra ball.

## Tests

    npm test                    # unit tests: scorecard, prediction points, rate limiter, Ask answers, summary facts
    npm run test:contract       # API contract tests; set BASE_URL to test a deployed server
    node loadtest.mjs           # 50 WebSocket clients

The contract tests cover health, signup and login, role enforcement, WebSocket replay order, one prediction per over, Ask, chat moderation (422) and the rate limit (429).

Load test (21 Dec 2026, on an earlier deployment): 50 of 50 clients connected, no missed balls, and the worst spread between the first and last client receiving the same ball was 34 ms. This is the spread between receivers, not end-to-end latency.

## Deployment

Hosted on Railway with a Neon Postgres database. `npm run build` builds the web app and `npm start` runs the server.

## Scaling: what breaks first at 100,000 fans

1. **A single Node process** holds every socket and sends every ball to every fan.
2. **Mass reconnects:** each reconnect queries the database for missed balls, and `/api/matches` reads the whole current game on every request.
3. **LLM free-tier limits** for moderation and Ask.
4. **In-memory rate limits** are per process.

Plan: run several hub instances behind Redis pub/sub, with one dedicated simulator; cache recent balls and the scorecard in Redis; move the rate limits to Redis; and use a queue for LLM calls. Today the app must run as a single instance.

## AI usage log

**While building (Claude, an AI chat assistant from Anthropic):**
- Used to discuss the architecture and the requirements, and to draft most of the TypeScript and React code, the tests and this documentation.
- I ran, tested and debugged everything, deployed it, and fixed problems as they appeared, for example the simulator sequence conflict and the header overlap.
- I also used it to choose hosting when Render's free hours ran out, and moved the deployment to Railway.

**Inside the product (Groq, `openai/gpt-oss-20b`):** commentary lines, classifying Ask questions, chat moderation and innings summaries. Each use is guarded by code, as described in ARCHITECTURE.md.
