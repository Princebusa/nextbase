# Ampere Support API

Express server for the documentation-grounded support assistant. Node runs the compiled server. Chat calls Groq (`openai/gpt-oss-20b`). Doc embeddings are local `sentence-transformers/all-MiniLM-L6-v2` vectors in Qdrant. The browser never sees the chat key.

## Commands

From the monorepo root, copy `.env.example` to `.env`, then:

```bash
docker compose up -d
npm install
npm run db:generate -w api
npm run db:deploy -w api
npm run ingest -w api
npm run dev -w api
```

| Script | What it does |
|---|---|
| `npm run dev -w api` | API on port 4000 |
| `npm run build -w api` | Generate the Prisma client and compile to `dist/` |
| `npm start -w api` | Run the compiled server |
| `npm run ingest -w api` | Fetch `llms-full.txt`, chunk it, embed it |
| `npm run db:deploy -w api` | Apply the Postgres migrations (transcript, conversation memory) |
| `npm test -w api` | Guardrail, router, memory, context, and harness tests |
| `npm run typecheck -w api` | `tsc --noEmit` |

`GET /api/v1/health` returns `database: "up"` or HTTP 503.

`POST /api/v1/chat` body: `{ "conversationId"?: string, "message": string }`.

`GET /api/v1/conversations/:id` returns the server transcript.

`POST /api/v1/admin/ingest` stays closed until `INGEST_TOKEN` is set. Send `Authorization: Bearer <token>`.
