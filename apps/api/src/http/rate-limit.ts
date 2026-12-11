import type { RequestHandler } from "express"
import { config } from "../config.js"
import { errorBody } from "./errors.js"

const buckets = new Map<string, { count: number; resetAt: number }>()

export const rateLimit: RequestHandler = (req, res, next) => {
  const key = req.ip || req.socket.remoteAddress || "local"
  const now = Date.now()
  const current = buckets.get(key)
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + 60_000 })
    next()
    return
  }
  if (current.count >= config.rateLimitPerMinute) {
    res.status(429).json(errorBody("rate_limited", "Too many messages. Wait a minute and try again."))
    return
  }
  current.count += 1
  next()
}
