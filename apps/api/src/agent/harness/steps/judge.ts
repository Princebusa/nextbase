import { z } from "zod"
import { config } from "../../../config.js"
import type { EvidenceItem } from "../../../domain.js"
import { buildJudgeContext } from "../../context/builder.js"
import { ambiguousConnect, percentMissing } from "../../router/signals.js"
import { roundScore } from "../result.js"
import type { Turn } from "../turn.js"

const judgeSchema = z.object({
  verdict: z.enum(["sufficient", "partial", "none", "ambiguous", "conflict"]),
  missing: z.string().nullable(),
  refinedQuery: z.string().nullable(),
})

export type Verdict = z.infer<typeof judgeSchema>["verdict"]
export type Assessment = z.infer<typeof judgeSchema>

const none = (verdict: Verdict, missing: string | null = null): Assessment => ({ verdict, missing, refinedQuery: null })

// Decide whether the evidence covers the question. Rules and scores decide the clear cases;
// the model is only asked when the score is not decisive.
export async function assess(turn: Turn, query: string, pack: EvidenceItem[]): Promise<Assessment> {
  const { trace, budget } = turn

  if (ambiguousConnect(turn.message, turn.memory.facts.channel)) {
    trace.push({ step: "judge", outcome: "ambiguous_by_rule" })
    return none("ambiguous")
  }
  if (pack.length === 0 || percentMissing(turn.message, pack)) {
    trace.push({ step: "judge", outcome: pack.length === 0 ? "none" : "number_not_in_docs" })
    return none("none")
  }

  const top = pack[0]!.score
  const second = pack[1]
  const maybeConflict =
    second !== undefined && second.score >= config.retrieval.highScore && second.documentId !== pack[0]!.documentId

  if (top >= config.retrieval.highScore && !maybeConflict) {
    trace.push({ step: "judge", outcome: "sufficient_by_score", detail: { topScore: roundScore(top) } })
    return none("sufficient")
  }

  if (!budget.canCallModel()) {
    trace.push({ step: "judge", outcome: "skipped_budget" })
    return none("partial", "The evidence check was cut short.")
  }

  budget.ensureTime()
  budget.spendModelCall()
  const context = buildJudgeContext({ query, pack }, config.context)
  const judged = await turn.deps.completeJson({
    system: context.system,
    user: context.user,
    schema: judgeSchema,
    timeoutMs: budget.remainingMs(),
  })
  trace.push({ step: "judge", outcome: judged.verdict, detail: { contextTokens: context.report.tokens } })
  return judged
}
