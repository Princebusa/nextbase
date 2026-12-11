import { z } from "zod"
import { config } from "../../../config.js"
import { DependencyError, ModelOutputError, ModelTimeoutError } from "../../../llm/errors.js"
import { buildRewriteContext } from "../../context/builder.js"
import { mentionsConnect, needsRewrite } from "../../router/signals.js"
import type { Turn } from "../turn.js"

const rewriteSchema = z.object({ query: z.string().trim().min(1) })

// Turn the user's message into a standalone search query, using the transcript and memory for pronouns.
// A failed rewrite is not fatal: the user's own words are a valid query.
export async function rewriteQuery(turn: Turn): Promise<string> {
  let query = turn.message

  if (needsRewrite(turn.message, turn.history) && turn.budget.canCallModel()) {
    try {
      turn.budget.ensureTime()
      turn.budget.spendModelCall()
      const context = buildRewriteContext(
        { message: turn.message, history: turn.history, memory: turn.memory },
        config.context,
      )
      const rewritten = await turn.deps.completeJson({
        system: context.system,
        user: context.user,
        schema: rewriteSchema,
        timeoutMs: turn.budget.remainingMs(),
      })
      query = rewritten.query
      turn.trace.push({ step: "rewrite", outcome: "rewritten", detail: { contextTokens: context.report.tokens } })
    } catch (error) {
      const soft = error instanceof ModelTimeoutError || error instanceof ModelOutputError || error instanceof DependencyError
      if (!soft || (error instanceof DependencyError && !config.groqApiKey)) throw error
      turn.trace.push({ step: "rewrite", outcome: "skipped" })
    }
  } else {
    const hadUser = turn.history.some((message) => message.role === "user")
    turn.trace.push({ step: "rewrite", outcome: hadUser ? "standalone" : "no_history" })
  }

  // Memory fills in what the user said earlier: "connect my bot" after "I use Telegram".
  const channel = turn.memory.facts.channel
  if (channel && mentionsConnect(turn.message) && !query.toLowerCase().includes(channel)) {
    query = `${query} ${channel}`
    turn.trace.push({ step: "memory", outcome: "used_channel", detail: { channel } })
  }

  return query
}
