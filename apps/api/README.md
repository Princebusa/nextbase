# Ampere Support API

Express server for the documentation-grounded support assistant. Bun runs the TypeScript. Chat calls Groq (`openai/gpt-oss-20b`). Doc embeddings are local `sentence-transformers/all-MiniLM-L6-v2` vectors in Qdrant. The browser never sees the chat key.

## Commands

From the monorepo root, copy `.env.example` to `.env`, then:

```bash
docker compose up -d
cd apps/api
bun install
bun run db:generate
bun run db:deploy
bun run ingest
bun run dev
```

| Script | What it does |
|---|---|
| `bun run dev` | API on port 4000 |
| `bun run ingest` | Fetch `llms-full.txt`, chunk it, embed it |
| `bun run db:deploy` | Apply the Postgres migrations (transcript, conversation memory) |
| `bun test src` | Guardrail, router, memory, context, and harness tests |
| `bun run typecheck` | `tsc --noEmit` |

`GET /api/v1/health` returns `database: "up"` or HTTP 503.

`POST /api/v1/chat` body: `{ "conversationId"?: string, "message": string }`.

`GET /api/v1/conversations/:id` returns the server transcript.

`POST /api/v1/admin/ingest` stays closed until `INGEST_TOKEN` is set. Send `Authorization: Bearer <token>`.
