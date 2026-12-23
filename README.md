# Krikbuzz Live

Real-time cricket match centre with AI. Live: https://krikbuzz-live-production-ebc3d2fc.up.railway.app

```mermaid
flowchart LR
  Sim[Ball simulator] --> DB[(Postgres)]
  Sim --> Hub[WebSocket hub]
  Hub --> Web[React app]
  Web --> API[Express API]
  API --> DB
  API --> LLM[Groq]
```

## Run locally
Needs Node 22+ and Postgres. Copy `.env.example` to `.env`, set the values and add `GROQ_API_KEY`.

    npm install && npm run dev
    cd web && npm install && npm run dev

## Tests
    npm test                    # unit tests
    npm run test:contract       # needs a running server; set BASE_URL for another host
    node loadtest.mjs           # 50 clients against the live link

Load test on 21 Dec 2026: 50/50 connected, no gaps, 34 ms worst spread between clients
(spread between receivers, not end-to-end latency).

## Design decisions
- **Reconnect:** a socket joins first and queues live balls, replays everything after `since`, then flushes the queue, skipping duplicates by `seq`. Balls are saved before they are broadcast.
- **No invented stats:** the LLM only classifies the question. Code computes every number or refuses. Answers cover the current game.
- **Commentary:** the LLM writes a pool of lines hourly; each ball fills one with its player names. This saves quota and never delays the feed.
- **Predictions:** share a lock with the simulator, so an over cannot start mid-save. 10 points for the right bucket, 3 for a neighbouring one. `over` is 1-based.
- **Moderation:** blocked-word list, then the LLM. If the LLM fails, only the list applies.

## What breaks first at 100,000 fans
1. The single Node process holding every socket and fanning out each ball.
2. Mass reconnects: each one queries the database for missed balls. `/api/matches` also reads the whole game per request.
3. LLM free-tier limits for moderation and Ask.

Next steps: several hub instances with Redis pub/sub, one separate simulator, cached recent balls and score, shared rate limits.
Today the app must run as a single instance.
