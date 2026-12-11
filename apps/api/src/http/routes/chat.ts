import type { Express } from "express"
import { config } from "../../config.js"
import { chatRequestSchema, chatResponseSchema } from "../../contracts.js"
import { appendMessage, conversationExists, createConversation, loadHistory, saveRun } from "../../db/conversations.js"
import { harnessDeps } from "../../compose.js"
import { lastChatModel } from "../../llm/adapter.js"
import { runHarness } from "../../harness/machine.js"
import { newId } from "../../ids.js"
import { asyncRoute } from "../async-route.js"
import { errorBody, HttpError } from "../errors.js"
import { rateLimit } from "../rate-limit.js"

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

      const history = await loadHistory(conversationId, config.historyMaxMessages)
      await appendMessage({ conversationId, role: "user", content: body.message })

      const result = await runHarness({ message: body.message, history }, harnessDeps)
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
        res
          .status(result.statusCode)
          .json(errorBody(result.code ?? "internal", result.message ?? "The assistant hit an unexpected error. Try again."))
        return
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

      const payload = {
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
      }

      res.status(200).json(chatResponseSchema.parse(payload))
    }),
  )
}
