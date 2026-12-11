# Ampere Support API

Express server for the documentation-grounded support assistant.

```bash
bun install
bun run dev
```

`GET http://localhost:4000/api/v1/health` checks Postgres. It returns `database: "up"` or HTTP 503.

```bash
docker compose up -d
bun run db:deploy
```

Copy `../../.env.example` to `../../.env` and set `DATABASE_URL` before `db:deploy`.
