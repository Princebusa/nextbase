# How to run (reviewers)

One path: set up once, then start **API + UI with a single command**.

This project uses **cloud Postgres** and **Qdrant Cloud**. There is no local Docker dependency.

| Service | URL |
|---|---|
| Chat UI | http://localhost:3000 |
| API | http://localhost:4000 |
| Health | http://localhost:4000/api/v1/health |

---

## Requirements

- **Node.js 22+**
- A **cloud Postgres** database (for example Neon) → `DATABASE_URL`
- A **Qdrant Cloud** cluster → `QDRANT_URL` + `QDRANT_API_KEY`
- A **Groq API key** for chat → `GROQ_API_KEY`

Embeddings run locally on the API machine (`sentence-transformers/all-MiniLM-L6-v2`). Vectors are stored in Qdrant Cloud. No OpenAI embedding key is needed.

---

## 1. First-time setup (once)

From the **repo root** (`monorepo/`):

```bash
cp .env.example .env
```

Edit `.env` and set:

```env
GROQ_API_KEY=your_groq_key_here
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DB?sslmode=require
QDRANT_URL=https://YOUR-CLUSTER.aws.cloud.qdrant.io
QDRANT_API_KEY=your_qdrant_api_key
```

Leave local defaults for:

```env
PUBLIC_API_URL=http://localhost:4000
WEB_ORIGIN=http://localhost:3000
```

Then run:

```bash
npm run setup
```

That command:

1. Installs dependencies (`npm install`)
2. Generates the Prisma client and applies migrations to cloud Postgres

It does **not** re-embed the docs. The shared Qdrant Cloud collection already has the Ampere doc vectors. Only run ingest if you intentionally want to rebuild that collection:

```bash
npm run ingest -w api
```

(First ingest downloads the MiniLM model into `.cache/` and can take a few minutes.)

---

## 2. Start API + UI (one command)

```bash
npm run dev
```

This uses Turborepo to start both workspaces together:

- `apps/api` → Express on **port 4000**
- `apps/web` → Vite on **port 3000**

Open **http://localhost:3000** in a browser.

Ask: `How do I connect Telegram?`

You should see a status label, an answer, and clickable source headings. That means the UI → API → docs path is working.

Stop both with `Ctrl+C` in that terminal.

---

## 3. Optional: hit the API without the UI

With `npm run dev` already running:

```bash
curl -s http://localhost:4000/api/v1/health

curl -s http://localhost:4000/api/v1/chat \
  -H "content-type: application/json" \
  -d "{\"message\":\"How do I connect Telegram?\"}"
```

Full request/response shapes: [API.md](./API.md).

---

## Env vars (what matters)

| Variable | Required | Used by | Notes |
|---|---|---|---|
| `GROQ_API_KEY` | yes | API | Chat model key (never sent to the browser) |
| `DATABASE_URL` | yes | API | Cloud Postgres connection string |
| `QDRANT_URL` | yes | API | Qdrant Cloud cluster URL |
| `QDRANT_API_KEY` | yes | API | Qdrant Cloud API key |
| `QDRANT_COLLECTION` | no | API | Default `ampere_docs` |
| `PUBLIC_API_URL` | yes for UI | Web | Local default `http://localhost:4000` |
| `WEB_ORIGIN` | yes | API | CORS origin; local default `http://localhost:3000` |
| `PORT` | no | API | Default `4000` |
| `WEB_PORT` | no | Web | Default `3000` |
| `INGEST_TOKEN` | no | API | Leave empty unless you need `POST /api/v1/admin/ingest` |

Copy from `.env.example`. Harness / retrieval / chunk knobs have code defaults and are not required in `.env`.

---

## If something fails

| Symptom | Check |
|---|---|
| UI loads but answers fail | `curl http://localhost:4000/api/v1/health` — need `database` and `vectors` both `"up"` |
| Health says database down | `DATABASE_URL` (Neon pooler URL, SSL, IP allowlist if any) |
| Health says vectors down | `QDRANT_URL` and `QDRANT_API_KEY` |
| Empty / “not documented” for basic docs questions | Confirm `QDRANT_URL` / collection; only then `npm run ingest -w api` if vectors are missing |
| CORS errors in the browser | `WEB_ORIGIN` must match the UI origin (`http://localhost:3000`) |
| Groq / model errors | `GROQ_API_KEY` set; free tier may rate-limit (fallbacks are in `.env`) |

---

## Related docs

| Doc | What it covers |
|---|---|
| [API.md](./API.md) | HTTP shapes, streaming, sample curls |
| [DESIGN.md](./DESIGN.md) | Architecture, guardrails, escalation, budgets |
