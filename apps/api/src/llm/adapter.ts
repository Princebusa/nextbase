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

function isRetryable(error: unknown): boolean {
  const status = statusOf(error)
  if (status === 429 || status === 500 || status === 502 || status === 503) return true
  if (!(error instanceof Error)) return false
  return error.name === "APIConnectionError"
}

export function createModelAdapter() {
  const client = config.openaiApiKey
    ? new OpenAI({
        apiKey: config.openaiApiKey,
        timeout: config.harness.turnTimeoutMs,
        maxRetries: 0,
      })
    : null

  function requireClient(): OpenAI {
    if (!client) throw new DependencyError("OPENAI_API_KEY is not set.")
    return client
  }

  async function completeJson<T>(args: {
    system: string
    user: string
    schema: Schema<T>
    timeoutMs: number
  }): Promise<T> {
    const openai = requireClient()
    let sawInvalid = false

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await openai.chat.completions.create(
          {
            model: config.chatModel,
            temperature: 0,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: args.system },
              { role: "user", content: args.user },
            ],
          },
          { signal: AbortSignal.timeout(args.timeoutMs) },
        )
        const raw = response.choices[0]?.message?.content
        if (!raw) throw new ModelOutputError()
        const parsed: unknown = JSON.parse(raw)
        return args.schema.parse(parsed)
      } catch (error) {
        if (error instanceof ModelOutputError || error instanceof ZodError || error instanceof SyntaxError) {
          sawInvalid = true
          continue
        }
        if (isTimeout(error)) throw new ModelTimeoutError()
        if (attempt === 0 && isRetryable(error)) continue
        throw new DependencyError("The model provider is unavailable.")
      }
    }

    if (sawInvalid) throw new ModelOutputError()
    throw new DependencyError("The model provider is unavailable.")
  }

  return { completeJson }
}

export type ModelAdapter = ReturnType<typeof createModelAdapter>
