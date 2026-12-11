import OpenAI from "openai"
import { ZodError } from "zod"
import { config } from "../config.js"
import { DependencyError, ModelOutputError, ModelTimeoutError } from "./errors.js"

type Schema<T> = { parse: (data: unknown) => T }

function isTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return (
    error.name === "TimeoutError" ||
    error.name === "AbortError" ||
    error.name === "APIConnectionTimeoutError"
  )
}

function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object" || !("status" in error)) return undefined
  const status = (error as { status?: unknown }).status
  return typeof status === "number" ? status : undefined
}

function retryAfterMs(error: unknown, ceilingMs: number): number {
  const headers = (error as { headers?: unknown } | null)?.headers
  let raw: string | null | undefined
  if (headers && typeof (headers as Headers).get === "function") {
    raw = (headers as Headers).get("retry-after")
  } else if (headers && typeof headers === "object") {
    const value = (headers as Record<string, unknown>)["retry-after"]
    raw = typeof value === "string" ? value : undefined
  }
  const seconds = Number(raw)
  if (!Number.isFinite(seconds) || seconds <= 0) return Math.min(1500, ceilingMs)
  return Math.min(Math.ceil(seconds * 1000), ceilingMs)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRetryable(error: unknown): boolean {
  const status = statusOf(error)
  if (status === 429 || status === 500 || status === 502 || status === 503) return true
  if (!(error instanceof Error)) return false
  return error.name === "APIConnectionError"
}

function makeClient(apiKey: string, baseURL?: string): OpenAI {
  return new OpenAI({
    apiKey,
    baseURL,
    timeout: config.harness.turnTimeoutMs,
    maxRetries: 0,
  })
}

const chatModels = [config.chatModel, ...config.chatFallbackModels.filter((model) => model !== config.chatModel)]
const cooldownUntil = new Map<string, number>()
let lastUsedModel: string | null = null

export function lastChatModel(): string {
  return lastUsedModel ?? config.chatModel
}

function pickModel(): { model: string; waitMs: number } {
  const now = Date.now()
  const ready = chatModels.find((model) => (cooldownUntil.get(model) ?? 0) <= now)
  if (ready) return { model: ready, waitMs: 0 }
  const soonest = chatModels.reduce((best, model) =>
    (cooldownUntil.get(model) ?? 0) < (cooldownUntil.get(best) ?? 0) ? model : best,
  )
  return { model: soonest, waitMs: (cooldownUntil.get(soonest) ?? now) - now }
}

export function createModelAdapter() {
  const chatClient = config.groqApiKey ? makeClient(config.groqApiKey, config.groqBaseUrl) : null

  async function completeJson<T>(args: {
    system: string
    user: string
    schema: Schema<T>
    timeoutMs: number
  }): Promise<T> {
    if (!chatClient) throw new DependencyError("GROQ_API_KEY is not set.")
    const deadline = Date.now() + args.timeoutMs
    let sawInvalid = false
    let invalidCount = 0

    for (let attempt = 0; attempt < chatModels.length + 1; attempt++) {
      const { model, waitMs } = pickModel()
      const patience = Math.min(6000, Math.max(deadline - Date.now() - 4000, 0))
      if (waitMs > 0) {
        if (waitMs > patience) throw new DependencyError("The model provider is rate limited.")
        await sleep(waitMs)
      }
      const remaining = deadline - Date.now()
      if (remaining <= 500) throw new ModelTimeoutError()

      try {
        const response = await chatClient.chat.completions.create(
          {
            model,
            temperature: 0,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: args.system },
              { role: "user", content: args.user },
            ],
            ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
          } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming,
          { signal: AbortSignal.timeout(remaining) },
        )
        const raw = response.choices[0]?.message?.content
        if (!raw) throw new ModelOutputError()
        const parsed: unknown = JSON.parse(raw)
        const value = args.schema.parse(parsed)
        lastUsedModel = model
        return value
      } catch (error) {
        if (error instanceof ModelOutputError || error instanceof ZodError || error instanceof SyntaxError) {
          sawInvalid = true
          invalidCount += 1
          if (invalidCount >= 2) break
          continue
        }
        const status = statusOf(error) ?? null
        console.error(JSON.stringify({ msg: "model_error", model, status, attempt }))
        if (isTimeout(error)) throw new ModelTimeoutError()
        if (status === 401 || status === 403) {
          throw new DependencyError("Groq rejected the API key or the model.")
        }
        if (isRetryable(error)) {
          const cool = status === 429 ? retryAfterMs(error, 60_000) : 1500
          cooldownUntil.set(model, Date.now() + Math.max(cool, status === 429 ? 8000 : 0))
          continue
        }
        throw new DependencyError("The model provider is unavailable.")
      }
    }

    if (sawInvalid) throw new ModelOutputError()
    throw new DependencyError("The model provider is unavailable.")
  }

  return { completeJson }
}

export type ModelAdapter = ReturnType<typeof createModelAdapter>
