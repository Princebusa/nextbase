import { z } from "zod"
import { config } from "../../../config.js"
import type { EvidenceItem, SourceCitation } from "../../../domain.js"
import { buildDraftContext } from "../../context/builder.js"
import { checkAnswer } from "../../guardrails/output.js"
import type { Turn } from "../turn.js"
import type { Verdict } from "./judge.js"

const draftSchema = z.object({
  text: z.string().trim().min(1),
  proposedStatus: z.enum(["answered", "partial"]),
  quotes: z.array(z.object({ chunkId: z.string(), quote: z.string() })).default([]),
})

export type DraftOutcome =
  | { ok: true; text: string; proposedStatus: "answered" | "partial"; sources: SourceCitation[] }
  | { ok: false }

// Draft, run the output guardrails, and on rejection repair once with the exact reasons.
// Nothing leaves this function unless every output check passed.
export async function draftAnswer(
  turn: Turn,
  input: { pack: EvidenceItem[]; verdict: Verdict; missing: string | null },
): Promise<DraftOutcome> {
  const allowedHosts = [new URL(config.docs.siteOrigin).host]
  let errors: string[] | undefined

  for (let attempt = 0; attempt <= config.harness.maxRepairs; attempt += 1) {
    if (!turn.budget.canCallModel()) return { ok: false }
    turn.budget.ensureTime()
    turn.budget.spendModelCall()

    const context = buildDraftContext(
      {
        message: turn.message,
        history: turn.history,
        memory: turn.memory,
        pack: input.pack,
        verdict: input.verdict,
        missing: input.missing,
        errors,
      },
      config.context,
    )

    const draft = await turn.deps.completeJson({
      system: context.system,
      user: context.user,
      schema: draftSchema,
      timeoutMs: turn.budget.remainingMs(),
    })
    turn.trace.push({
      step: "draft",
      outcome: errors ? "repair" : "ok",
      detail: {
        contextTokens: context.report.tokens,
        chunks: context.report.chunksIncluded,
        droppedChunks: context.report.chunksDropped,
      },
    })

    const checked = checkAnswer({
      text: draft.text,
      quotes: draft.quotes,
      pack: context.used,
      question: turn.message,
      allowedHosts,
    })

    if (checked.errors.length === 0) {
      turn.trace.push({ step: "verify", outcome: "bound", detail: { quotes: checked.sources.length, droppedQuotes: checked.droppedQuotes } })
      return { ok: true, text: checked.text, proposedStatus: draft.proposedStatus, sources: checked.sources }
    }

    turn.trace.push({
      step: "verify",
      outcome: checked.sources.length === 0 ? "unbound" : "rejected",
      detail: { problems: checked.errors.length, reason: checked.errors[0]!.slice(0, 140) },
    })
    errors = checked.errors
  }

  return { ok: false }
}
