import type { Express, Response } from "express"
import { config } from "../../config.js"
import { chatRequestSchema, chatResponseSchema } from "../../contracts.js"
import { appendMessage, conversationExists, createConversation, loadHistory, saveRun } from "../../db/conversations.js"
import { harnessDeps } from "../../compose.js"
import { redactSecrets } from "../../agent/guardrails/input.js"
import type { TraceEvent } from "../../domain.js"
import { lastChatModel } from "../../llm/adapter.js"
import { runHarness } from "../../agent/harness/runner.js"
import { newId } from "../../ids.js"
import { asyncRoute } from "../async-route.js"
import { errorBody, HttpError } from "../errors.js"
import { rateLimit } from "../rate-limit.js"

type ChatPayload = ReturnType<typeof chatResponseSchema.parse>

type TurnOutcome =
  | { ok: true; payload: ChatPayload }
  | { ok: false; status: number; code: string; message: string }

const DELTA_WORDS = 3
const DELTA_DELAY_MS = 16

async function runTurn(
  conversationId: string,
  message: string,
  started: number,
  onStep?: (event: TraceEvent) => void,
): Promise<TurnOutcome> {
  const history = await loadHistory(conversationId, config.historyMaxMessages)
  const safe = redactSecrets(message)
  await appendMessage({ conversationId, role: "user", content: safe.text })

  const result = await runHarness({ message: safe.text, history, redactions: safe.count }, harnessDeps, onStep)
  const runId = newId("run")
  await saveRun({
    id: runId,
    conversationId,
    terminal: result.terminal,
    stopReason: result.stopReason,
    trace: result.steps,
    modelCalls: result.modelCalls,
    latencyMs: Date.now() - started,
  })

  console.log(
    JSON.stringify({
      msg: "chat_turn",
      runId,
      terminal: result.terminal,
      stopReason: result.stopReason,
      modelCalls: result.modelCalls,
      steps: result.steps.map((step) => step.step),
    }),
  )

  if (!result.ok || !result.answer || !result.nextAction) {
    return {
      ok: false,
      status: result.statusCode,
      code: result.code ?? "internal",
      message: result.message ?? "The assistant hit an unexpected error. Try again.",
    }
  }

  const messageId = await appendMessage({
    conversationId,
    role: "assistant",
    content: result.answer.text,
    status: result.answer.status,
    label: result.answer.label,
    sources: result.sources,
    nextAction: result.nextAction,
    runId,
  })

  return {
    ok: true,
    payload: chatResponseSchema.parse({
      conversationId,
      messageId,
      answer: result.answer,
      sources: result.sources,
      nextAction: result.nextAction,
      run: {
        id: runId,
        terminal: result.terminal,
        stopReason: result.stopReason,
        steps: result.steps,
      },
      meta: {
        model: result.modelCalls > 0 ? lastChatModel() : config.chatModel,
        modelCalls: result.modelCalls,
        processingTimeMs: Date.now() - started,
      },
    }),
  }
}

function openStream(res: Response) {
  res.status(200)
  res.setHeader("content-type", "text/event-stream; charset=utf-8")
  res.setHeader("cache-control", "no-cache, no-transform")
  res.setHeader("connection", "keep-alive")
  res.setHeader("x-accel-buffering", "no")
  res.flushHeaders()

  let open = true
  res.on("close", () => {
    open = false
  })

  return {
    isOpen: () => open,
    send(event: string, data: unknown) {
      if (!open) return
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    },
    end() {
      if (open) res.end()
      open = false
    },
  }
}

function pieces(text: string): string[] {
  const words = text.match(/\S+\s*/g) ?? [text]
  const out: string[] = []
  for (let index = 0; index < words.length; index += DELTA_WORDS) {
    out.push(words.slice(index, index + DELTA_WORDS).join(""))
  }
  return out
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function registerChat(app: Express) {
  app.post(
    "/api/v1/chat",
    rateLimit,
    asyncRoute(async (req, res) => {
      const started = Date.now()
      const body = chatRequestSchema.parse(req.body)
      const conversationId = body.conversationId ?? (await createConversation())
      if (body.conversationId && !(await conversationExists(body.conversationId))) {
        throw new HttpError(404, "conversation_not_found", "That conversation does not exist.")
      }

      if (!body.stream) {
        const outcome = await runTurn(conversationId, body.message, started)
        if (!outcome.ok) {
          res.status(outcome.status).json(errorBody(outcome.code, outcome.message))
          return
        }
        res.status(200).json(outcome.payload)
        return
      }

      const stream = openStream(res)
      try {
        stream.send("start", { conversationId })
        const outcome = await runTurn(conversationId, body.message, started, (event) =>
          stream.send("step", event),
        )
        if (!outcome.ok) {
          stream.send("error", { code: outcome.code, message: outcome.message })
          return
        }

        const { answer } = outcome.payload
        stream.send("answer", { status: answer.status, label: answer.label })
        for (const piece of pieces(answer.text)) {
          if (!stream.isOpen()) return
          stream.send("delta", { text: piece })
          await pause(DELTA_DELAY_MS)
        }
        stream.send("done", outcome.payload)
      } catch (error) {
        console.error(JSON.stringify({ msg: "stream_error", name: error instanceof Error ? error.name : "unknown" }))
        stream.send("error", { code: "internal", message: "The assistant hit an unexpected error. Try again." })
      } finally {
        stream.end()
      }
    }),
  )
}
