# How to run (reviewers)

One path: set up once, then start **API + UI with a single command**.

| Service | URL |
|---|---|
| Chat UI | http://localhost:3000 |
| API | http://localhost:4000 |
| Health | http://localhost:4000/api/v1/health |

---

## Requirements

- **Node.js 22+**
- **Docker** (local Postgres + Qdrant), **or** your own Postgres URL and Qdrant Cloud URL/key
- A **Groq API key** for chat (`GROQ_API_KEY`)

Embeddings run locally (`sentence-transformers/all-MiniLM-L6-v2`). No OpenAI embedding key is needed.

---

## 1. First-time setup (once)

From the **repo root** (`monorepo/`):

```bash
cp .env.example .env
```

Edit `.env` and set at least:

```env
GROQ_API_KEY=your_groq_key_here
```

If you use the included Docker stack, leave the defaults for `DATABASE_URL` and `QDRANT_URL`.  
If you use hosted Postgres / Qdrant Cloud, set `DATABASE_URL`, `QDRANT_URL`, and `QDRANT_API_KEY` instead.

Then run:

```bash
npm run setup
```

That command:

1. Starts Postgres + Qdrant (`docker compose up -d`)
2. Installs dependencies (`npm install`)
3. Generates the Prisma client and applies migrations
4. Ingests Ampere docs into Qdrant (first run can take a few minutes)

**Skip Docker** if your `.env` already points at hosted Postgres and Qdrant:

```bash
npm install
npm run db:generate -w api
npm run db:deploy -w api
npm run ingest -w api
```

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
| `DATABASE_URL` | yes | API | Postgres connection string |
| `QDRANT_URL` | yes | API | Vector store URL |
| `QDRANT_API_KEY` | if cloud | API | Empty for local Docker Qdrant |
| `QDRANT_COLLECTION` | no | API | Default `ampere_docs` |
| `PUBLIC_API_URL` | yes for UI | Web | Local default `http://localhost:4000` |
| `WEB_ORIGIN` | yes | API | CORS origin; local default `http://localhost:3000` |
| `PORT` | no | API | Default `4000` |
| `WEB_PORT` | no | Web | Default `3000` |
| `INGEST_TOKEN` | no | API | Leave empty unless you need `POST /api/v1/admin/ingest` |

See `.env.example` for the full list (harness budgets, model names, score floors).

---

## If something fails

| Symptom | Check |
|---|---|
| UI loads but answers fail | `curl http://localhost:4000/api/v1/health` — need `database` and `vectors` both `"up"` |
| Health says database down | `docker compose ps` or your `DATABASE_URL` |
| Health says vectors down | Qdrant running, or `QDRANT_URL` / `QDRANT_API_KEY` |
| Empty / “not documented” for basic docs questions | Run `npm run ingest -w api` again |
| CORS errors in the browser | `WEB_ORIGIN` must match the UI origin (`http://localhost:3000`) |
| Groq / model errors | `GROQ_API_KEY` set; free tier may rate-limit (fallbacks are in `.env`) |

---

## Related docs

| Doc | What it covers |
|---|---|
| [API.md](./API.md) | HTTP shapes, streaming, sample curls |
| [DESIGN.md](./DESIGN.md) | Architecture, guardrails, escalation, budgets |
