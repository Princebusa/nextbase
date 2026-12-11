// The harness: a bounded state machine for one customer turn.
//
//   intake -> input guardrails -> route -> rewrite -> search -> judge -> (refine) -> (expand) -> draft
//          -> output guardrails -> result
//
// Code owns every transition and every budget. The model only rewrites a query, judges coverage,
// or drafts text, and its draft is never shown until the output guardrails pass.
import type { EvidenceItem, HistoryMessage, SourceCitation, TraceEvent } from "../../domain.js"
import type { AnswerStatus, NextAction, StopReason } from "../../domain.js"
import { config } from "../../config.js"
import { DependencyError, ModelOutputError, ModelTimeoutError } from "../../llm/errors.js"
import { HUMAN_SUPPORT_ACTION, NOT_DOCUMENTED_ACTION, REDACTION_NOTICE, checkInput } from "../guardrails/input.js"
import { emptyMemory } from "../memory/memory.js"
import type { ConversationMemory } from "../memory/types.js"
import { classifyIntent } from "../router/intent.js"
import { replyFor } from "../router/replies.js"
import { shouldExpand } from "../router/signals.js"
import { expandSection } from "../tools/expand-section.js"
import { searchDocs } from "../tools/search-docs.js"
import { createBudget } from "./budgets.js"
import type { HarnessDeps } from "./deps.js"
import {
  CLARIFY,
  NO_ACTION,
  NO_EVIDENCE,
  UNVERIFIED,
  failureResult,
  nextActionFor,
  productResult,
  type HarnessResult,
} from "./result.js"
import { draftAnswer } from "./steps/draft.js"
import { assess } from "./steps/judge.js"
import { rewriteQuery } from "./steps/rewrite.js"
import { createTrace } from "./trace.js"
import type { Turn } from "./turn.js"

export type { HarnessResult } from "./result.js"

export type HarnessInput = {
  message: string
  history: HistoryMessage[]
  memory?: ConversationMemory
  redactions?: number
}

type Outcome = {
  status: AnswerStatus
  text: string
  stopReason: StopReason
  sources?: SourceCitation[]
  nextAction?: NextAction
}

export async function runHarness(
  input: HarnessInput,
  deps: HarnessDeps,
  onStep?: (event: TraceEvent) => void,
): Promise<HarnessResult> {
  const trace = createTrace(onStep)
  const budget = createBudget(config.harness, deps.now, () => trace.steps.length)
  const turn: Turn = {
    message: input.message,
    history: input.history,
    memory: input.memory ?? emptyMemory(),
    deps,
    budget,
    trace,
  }

  const finish = (outcome: Outcome): HarnessResult =>
    productResult({
      status: outcome.status,
      text: input.redactions ? `${outcome.text}\n\n${REDACTION_NOTICE}` : outcome.text,
      stopReason: outcome.stopReason,
      sources: outcome.sources ?? [],
      nextAction: outcome.nextAction ?? NO_ACTION,
      steps: trace.steps,
      modelCalls: budget.modelCalls,
    })

  try {
    trace.push({ step: "intake", outcome: "ok" })
    if (input.redactions) trace.push({ step: "policy", outcome: "redacted", detail: { secrets: input.redactions } })
    budget.ensureTime()

    // 1. Input guardrails: refuse or escalate before anything is searched.
    const gate = checkInput(turn.message)
    if (gate.action === "refuse") {
      trace.push({ step: "policy", outcome: "refuse", detail: { rule: gate.rule } })
      return finish({ status: "refused", text: gate.text, stopReason: "policy_refused" })
    }
    if (gate.action === "escalate") {
      trace.push({ step: "policy", outcome: "escalate", detail: { rule: gate.rule } })
      return finish({
        status: "escalated",
        text: gate.text,
        stopReason: "policy_escalated",
        nextAction: HUMAN_SUPPORT_ACTION,
      })
    }
    trace.push({ step: "policy", outcome: "allow" })

    // 2. Router: chat about the chat and small talk never touch the docs.
    const intent = classifyIntent(turn.message)
    trace.push({ step: "route", outcome: intent.kind === "conversation" ? `conversation:${intent.scope}` : intent.kind })
    if (intent.kind !== "docs_question") {
      const reply = replyFor(intent, turn.memory, turn.history)
      return finish({ status: reply.status, text: reply.text, stopReason: reply.stopReason })
    }

    // 3. Rewrite, search, judge.
    const query = await rewriteQuery(turn)
    let pack: EvidenceItem[] = await searchDocs(turn, query)
    let assessment = await assess(turn, query, pack)

    if ((assessment.verdict === "none" || assessment.verdict === "partial") && assessment.refinedQuery && budget.canRetrieve()) {
      const second = await searchDocs(turn, assessment.refinedQuery)
      if ((second[0]?.score ?? 0) > (pack[0]?.score ?? 0)) pack = second
      assessment = await assess(turn, query, pack)
    }

    if (shouldExpand(turn.message, pack, assessment.verdict)) pack = await expandSection(turn, pack)

    // 4. Terminal branches that need no draft.
    if (assessment.verdict === "ambiguous") {
      return finish({
        status: "clarification_needed",
        text: CLARIFY,
        stopReason: "needs_clarification",
        nextAction: { type: "clarify", message: CLARIFY },
      })
    }
    if (assessment.verdict === "none" || pack.length === 0) {
      return finish({
        status: "refused",
        text: NO_EVIDENCE,
        stopReason: "no_evidence",
        nextAction: NOT_DOCUMENTED_ACTION,
      })
    }

    // 5. Draft, with the output guardrails inside the draft step.
    const drafted = await draftAnswer(turn, { pack, verdict: assessment.verdict, missing: assessment.missing })
    if (!drafted.ok) {
      return finish({
        status: "refused",
        text: UNVERIFIED,
        stopReason: "unverified_draft",
        nextAction: NOT_DOCUMENTED_ACTION,
      })
    }

    const cap: "answered" | "partial" = assessment.verdict === "sufficient" ? "answered" : "partial"
    const status: "answered" | "partial" = cap === "partial" || drafted.proposedStatus === "partial" ? "partial" : "answered"
    let text = drafted.text
    if (cap === "partial" && assessment.missing && !text.includes(assessment.missing)) {
      text = `${text}\n\nThe docs do not establish: ${assessment.missing}`
    }

    return finish({
      status,
      text,
      stopReason:
        assessment.verdict === "conflict" ? "conflict_disclosed" : status === "answered" ? "verified" : "verified_partial",
      sources: drafted.sources,
      nextAction: nextActionFor(status, assessment.verdict, turn.message),
    })
  } catch (error) {
    const steps = trace.steps
    const modelCalls = budget.modelCalls
    if (error instanceof ModelTimeoutError) {
      return failureResult({ statusCode: 504, code: "model_timeout", message: "The assistant took too long. Try again.", stopReason: "timeout", steps, modelCalls })
    }
    if (error instanceof ModelOutputError) {
      return failureResult({ statusCode: 502, code: "invalid_model_output", message: "The assistant could not produce a checkable answer. Try again.", stopReason: "invalid_output", steps, modelCalls })
    }
    if (error instanceof DependencyError) {
      return failureResult({ statusCode: 503, code: "dependency_down", message: "The assistant is temporarily unavailable. Try again.", stopReason: "dependency_down", steps, modelCalls })
    }
    throw error
  }
}
