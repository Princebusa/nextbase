# Ampere Support API

Express server for the documentation-grounded support assistant. Node runs the compiled server. Chat calls Groq (`openai/gpt-oss-20b`). Doc embeddings are local `sentence-transformers/all-MiniLM-L6-v2` vectors stored in **Qdrant Cloud**. Transcripts and memory use **cloud Postgres**. The browser never sees the chat key.

## Reviewer: API shapes

See **[docs/API.md](../../docs/API.md)** for:

- `POST /api/v1/chat` request and response fields
- What `answer.status`, `run.stopReason`, `sources`, and `nextAction` mean
- Streaming (`stream: true`) event order
- Multi-turn with `conversationId`
- Error codes and sample curls (succeed / refuse / escalate)

## Commands

From the monorepo root, copy `.env.example` to `.env`, set `GROQ_API_KEY`, `DATABASE_URL`, `QDRANT_URL`, and `QDRANT_API_KEY`, then:

```bash
npm run setup
npm run dev -w api
```

`npm run setup` installs deps and migrates cloud Postgres. It does **not** ingest docs — the shared Qdrant Cloud collection is expected to already have embeddings. Rebuild vectors only when you mean to:

```bash
npm run ingest -w api
```

| Script | What it does |
|---|---|
| `npm run dev -w api` | API on port 4000 |
| `npm run build -w api` | Generate the Prisma client and compile to `dist/` |
| `npm start -w api` | Run the compiled server |
| `npm run ingest -w api` | Optional: fetch `llms-full.txt`, chunk it, re-embed into Qdrant Cloud |
| `npm run db:deploy -w api` | Apply the Postgres migrations (transcript, conversation memory) |
| `npm test -w api` | Guardrail, router, memory, context, and harness tests |
| `npm run typecheck -w api` | `tsc --noEmit` |

Quick smoke:

```bash
curl -s http://localhost:4000/api/v1/health
curl -s http://localhost:4000/api/v1/chat \
  -H "content-type: application/json" \
  -d "{\"message\":\"How do I connect Telegram?\"}"
```

`POST /api/v1/admin/ingest` stays closed until `INGEST_TOKEN` is set. Send `Authorization: Bearer <token>`.

Full reviewer runbook: **[docs/HOW_TO_RUN.md](../../docs/HOW_TO_RUN.md)**.
