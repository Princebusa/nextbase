# Ampere Support API

Express server for the documentation-grounded support assistant.

```bash
bun install
bun run dev
```

`GET http://localhost:4000/api/v1/health` returns `{ "ok": true }` when the process is up.

Copy `../../.env.example` to `../../.env` before starting the database-backed routes.
