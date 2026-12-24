# Okoshko: map for a new developer or an agent

Online booking by link. One Node.js process serves the API and the built web app, data lives in one SQLite file.

## Commands
- `npm run dev:server` and `npm run dev:web`: development, web on port 5173 with a proxy to 3000.
- `npm run check`: linter, types, tests and the web build. Run it before every commit.
- `docker compose up --build`: the whole thing on http://localhost:3000.

## Structure
- `shared/contract.ts`: request schemas and response types, the only file both sides import.
- `server/src/bookings/book.ts`: booking and cancelling, the riskiest file.
- `server/src/calendars/`: schedule storage and slot arithmetic.
- `server/src/webhooks/`: outbox, sender and the built-in imitation of the external system.
- `server/src/auth/`: people, codes, sessions.
- `web/src/pages/`: one file per screen. `web/src/motion/`: all animation. `web/src/styles/tokens.css`: colours and sizes.

## Rules
Code rules live in `.cursor/rules/`. Read the one that matches the files you change.
