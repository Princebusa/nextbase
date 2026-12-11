# Ampere Support AI

Documentation-grounded support assistant for [Ampere](https://docs.ampere.sh/docs). The React app will call this API. The API runs a bounded support harness: policy, retrieval, draft, and a citation check. The model does not set the public status.

## What is running today

The Express API in `apps/api`, and the React chat in `apps/web`. The browser calls the API only. It does not call the model.

## Setup

Requirements: Bun, Docker, an OpenAI API key.

```bash
cp .env.example .env
```

Put your key in `OPENAI_API_KEY`. Leave `INGEST_TOKEN` empty unless you want `POST /api/v1/admin/ingest`.

```bash
docker compose up -d
bun install
cd apps/api
bun run db:generate
bun run db:deploy
bun run ingest
bun run dev
```

The API listens on `http://localhost:4000`. In another terminal:

```bash
cd apps/web
bun run dev
```

Open `http://localhost:3000`. Ask a question there. The answer shows a status, and "What I used" lists the harness steps. Sources stay collapsed until you open them.

`GET /api/v1/health` returns `database: "up"` when Postgres is reachable.

## Ask one question

```bash
curl -s http://localhost:4000/api/v1/chat \
  -H "content-type: application/json" \
  -d "{\"message\":\"How do I connect Telegram?\"}"
```

The JSON includes `answer`, `sources` (a quote from a retrieved chunk), and `run.steps`.

A billing question such as "Why was I charged twice?" returns `escalated` and does not search the docs. A question the docs do not support returns `refused`.

## Checks

```bash
cd apps/api
bun test src
bun run typecheck
```

With the API already running, from the repo root:

```bash
bun evals/run-evals.ts
```

## Harness

Each turn is a run with a fixed state machine. Policy can stop the turn before any model call. Retrieval is a tool the machine calls, at most twice. The draft may only quote the evidence pack. A quote that is not in the cited chunk is dropped. If none remain, the turn is `refused`.

Score floors start at `0.30` and `0.72` in `.env.example`. Change them after you look at real retrieval scores.
