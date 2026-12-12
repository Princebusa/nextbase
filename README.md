# Ampere Support AI

Documentation-grounded support assistant for [Ampere](https://docs.ampere.sh/docs). The React app calls this API. The API runs a layered support agent: guardrails, router, memory, context, and a bounded harness with a citation check. The model does not set the public status.

**Reviewers:** full runbook → **[docs/HOW_TO_RUN.md](docs/HOW_TO_RUN.md)**

## What is running today

The Express API in `apps/api`, and the React chat in `apps/web`. The browser calls the API only. It does not call the model.

## How to run (API + UI in one command)

Requirements: Node.js 22+, **cloud Postgres**, **Qdrant Cloud**, and a Groq API key. Embeddings run locally on the API host; vectors live in Qdrant Cloud. No Docker.

```bash
cp .env.example .env
# set GROQ_API_KEY, DATABASE_URL, QDRANT_URL, QDRANT_API_KEY in .env

npm run setup    # once: install + DB migrate (does not re-ingest docs)
npm run dev      # starts API (:4000) and UI (:3000) together
```

Open **http://localhost:3000**. Ask: `How do I connect Telegram?`

You should see a status label, grounded answer text, clickable source headings, and a next step when one is needed (for example the **Talk to a human** card).

`npm run setup` installs packages and applies Prisma migrations to cloud Postgres. Doc embeddings are expected to already exist in the shared Qdrant Cloud collection — setup does **not** run ingest. To rebuild vectors deliberately: `npm run ingest -w api`. Chat uses Groq (`openai/gpt-oss-20b`); each model has its own free token budget, so a 429 moves to the next entry in `CHAT_FALLBACK_MODELS`. Leave `INGEST_TOKEN` empty unless you need `POST /api/v1/admin/ingest`.

Health check: `GET http://localhost:4000/api/v1/health` → `database: "up"` and `vectors: "up"`.

## Ask one question (API)

Full request and response shapes, streaming events, status codes, and reviewer sample curls: **[docs/API.md](docs/API.md)**.

```bash
curl -s http://localhost:4000/api/v1/chat \
  -H "content-type: application/json" \
  -d "{\"message\":\"How do I connect Telegram?\"}"
```

The JSON includes `answer` (text + status + label), `sources` (quote + docs URL + section), `nextAction`, and `run.steps` so you can see what the harness did.

```bash
curl -N http://localhost:4000/api/v1/chat \
  -H "content-type: application/json" \
  -d "{\"message\":\"How do I connect Telegram?\",\"stream\":true}"
```

A billing question such as "Why was I charged twice?" returns `escalated` and does not search the docs. A question the docs do not support returns `refused`.

## Checks

```bash
npm test -w api
npm run typecheck -w api
```

With the API already running, from the repo root:

```bash
npm run evals
```

That runs the 24 questions in `evals/questions.json` (succeed / refuse / escalate / ambiguous / conversation) and writes `evals/results.md`. Latest local run: **24/24 passed**.

## Deploy the API on Render

Connect this repo as a Node web service. `render.yaml` sets the build and start commands. Render installs from `package-lock.json` and runs the compiled API with `node dist/index.js`.

Set these environment variables in the Render dashboard before the first deploy: `DATABASE_URL` (the Neon pooler URL), `GROQ_API_KEY`, `QDRANT_URL`, `QDRANT_API_KEY`, and `WEB_ORIGIN` (the origin of the deployed web app, so the browser is allowed by CORS). Run `npm run db:deploy -w api` once against that database if the migrations are not already applied. Ingest the docs with `npm run ingest -w api` from a machine that can reach Qdrant, or call `POST /api/v1/admin/ingest` after setting `INGEST_TOKEN`.

## Harness

Each turn is a run with a fixed state machine, built from layers under `apps/api/src/agent`:

| Layer | Job |
|---|---|
| `guardrails/` | Input: refuse injection, escalate wallet, billing, and account requests, remove secrets. Output: verified quotes, grounded figures and links, no claimed account actions. |
| `router/` | Sends chat about the chat, small talk, and off-topic requests away from the docs. |
| `memory/` | Remembers the user's channel, key mode, and past questions per conversation. |
| `context/` | Builds every prompt under a token budget and reports what it dropped. |
| `harness/` | The bounded state machine and its steps. Code owns transitions and budgets. |
| `tools/` | `search_docs` and `expand_section`. |

Only the docs path calls the model.

| Doc | Contents |
|---|---|
| [docs/HOW_TO_RUN.md](docs/HOW_TO_RUN.md) | Setup, env vars, one-command start for API + UI |
| [docs/API.md](docs/API.md) | HTTP API: request/response shapes, streaming, errors, sample curls |
| [docs/DESIGN.md](docs/DESIGN.md) | Architecture, knowledge / conflict / escalation policy, budgets |

Score floors start at `0.30` and `0.72` in `.env.example`. Change them after you look at real retrieval scores.
