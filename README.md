# Krikbuzz Live (backend, step 1)

Needs Node 22+ and Docker (or any Postgres).

    docker compose up -d
    cp .env.example .env    # change the secrets
    npm install
    npm run dev
    npm test

Check: http://localhost:3000/api/health
Live feed: npx wscat -c "ws://localhost:3000/ws?matchId=demo&since=0"

Run a single instance for now: the simulator and hub live in one process.
`over` is 1-based. Without `since`, the socket sends live balls only.
