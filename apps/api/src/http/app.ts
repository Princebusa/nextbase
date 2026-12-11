import cors from "cors"
import express, { type ErrorRequestHandler } from "express"
import { ZodError } from "zod"
import { config } from "../config.js"
import { prisma } from "../db/client.js"
import { asyncRoute } from "./async-route.js"
import { errorBody, HttpError } from "./errors.js"

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json(errorBody(err.code, err.message))
    return
  }

  if (err instanceof ZodError) {
    res.status(400).json(errorBody("invalid_input", "The request body is invalid."))
    return
  }

  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json(errorBody("invalid_input", "Request body must be JSON."))
    return
  }

  console.error(JSON.stringify({ msg: "unhandled_error", name: err instanceof Error ? err.name : "unknown" }))
  res.status(500).json(errorBody("internal", "The assistant hit an unexpected error. Try again."))
}

export function createApp() {
  const app = express()
  app.disable("x-powered-by")
  app.use(cors({ origin: config.webOrigin }))
  app.use(express.json({ limit: "32kb" }))

  app.get(
    "/api/v1/health",
    asyncRoute(async (_req, res) => {
      try {
        await prisma.$queryRaw`SELECT 1`
        res.json({ ok: true, service: "ampere-support-api", database: "up" })
      } catch {
        res.status(503).json(errorBody("dependency_down", "The database is unavailable."))
      }
    }),
  )

  app.use(onError)
  return app
}
