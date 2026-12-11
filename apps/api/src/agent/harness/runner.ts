import { z } from "zod"
import { config } from "../../config.js"
import type {
  AnswerLabel,
  AnswerStatus,
  EvidenceItem,
  HistoryMessage,
  NextAction,
  SourceCitation,
  StopReason,
  TraceEvent,
} from "../../domain.js"
import { DependencyError, ModelOutputError, ModelTimeoutError } from "../../llm/errors.js"
import { DRAFT_SYSTEM, draftUser, JUDGE_SYSTEM, judgeUser, REWRITE_SYSTEM, rewriteUser } from "../context/prompts.js"
import { emptyMemory } from "../memory/memory.js"
import type { ConversationMemory } from "../memory/types.js"
import type { HarnessDeps } from "./deps.js"
import { REDACTION_NOTICE, SUPPORT_NEXT, checkInput } from "../guardrails/input.js"
import { classifyIntent } from "../router/intent.js"
import { replyFor } from "../router/replies.js"
import { ambiguousConnect, mentionsConnect, needsRewrite, percentMissing, shouldExpand } from "../router/signals.js"
import { checkAnswer, type DraftQuote } from "../guardrails/output.js"

const LABELS: Record<AnswerStatus, AnswerLabel> = {
  answered: "Supported",
  partial: "Partially supported",
  refused: "Not documented",
  escalated: "Needs a person",
  clarification_needed: "Need a detail",
  conversation: "From this chat",
}

const NO_EVIDENCE = "The Ampere docs I searched do not establish the answer to that. I don't want to guess."
const UNVERIFIED =
  "I found related documentation, but I couldn't tie a reliable quote to an answer. I don't want to guess."
const CLARIFY = "Which channel do you want to connect: Telegram, Discord, or WhatsApp?"

const rewriteSchema = z.object({ query: z.string().trim().min(1) })
const judgeSchema = z.object({
  verdict: z.enum(["sufficient", "partial", "none", "ambiguous", "conflict"]),
  missing: z.string().nullable(),
  refinedQuery: z.string().nullable(),
})
const draftSchema = z.object({
  text: z.string().trim().min(1),
  proposedStatus: z.enum(["answered", "partial"]),
  quotes: z.array(z.object({ chunkId: z.string(), quote: z.string() })).default([]),
})

type Verdict = z.infer<typeof judgeSchema>["verdict"]

export type HarnessResult = {
  ok: boolean
  statusCode: number
  code?: string
  message?: string
  answer?: { text: string; status: AnswerStatus; label: AnswerLabel }
  sources: SourceCitation[]
  nextAction?: NextAction
  terminal: AnswerStatus | "failed"
  stopReason: StopReason
  steps: TraceEvent[]
  modelCalls: number
}

type Assessment = {
  verdict: Verdict
  missing: string | null
  refinedQuery: string | null
  modelCalls: number
}

function roundScore(score: number): number {
  if (!Number.isFinite(score)) return 0
  return Math.round(score * 100) / 100
}

function productResult(input: {
  status: AnswerStatus
  text: string
  stopReason: StopReason
  sources: SourceCitation[]
  nextAction: NextAction
  steps: TraceEvent[]
  modelCalls: number
}): HarnessResult {
  return {
    ok: true,
    statusCode: 200,
    answer: { text: input.text, status: input.status, label: LABELS[input.status] },
    sources: input.sources,
    nextAction: input.nextAction,
    terminal: input.status,
    stopReason: input.stopReason,
    steps: input.steps,
    modelCalls: input.modelCalls,
  }
}

function failureResult(
  statusCode: 502 | 503 | 504,
  code: string,
  message: string,
  stopReason: StopReason,
  steps: TraceEvent[],
  modelCalls: number,
): HarnessResult {
  return {
    ok: false,
    statusCode,
    code,
    message,
    sources: [],
    terminal: "failed",
    stopReason,
    steps,
    modelCalls,
  }
}

export async function runHarness(
  input: { message: string; history: HistoryMessage[]; memory?: ConversationMemory; redactions?: number },
  deps: HarnessDeps,
  onStep?: (event: TraceEvent) => void,
): Promise<HarnessResult> {
  const started = deps.now()
  const steps: TraceEvent[] = []
  let modelCalls = 0
  const limits = config.harness

  const push = (event: TraceEvent) => {
    steps.push(event)
    onStep?.(event)
  }

  const remaining = () => Math.max(1, limits.turnTimeoutMs - (deps.now() - started))

  const ensureTime = () => {
    if (deps.now() - started > limits.turnTimeoutMs || steps.length > limits.maxSteps) {
      throw new ModelTimeoutError()
    }
  }

  try {
    push({ step: "intake", outcome: "ok" })
    if (input.redactions) push({ step: "policy", outcome: "redacted", detail: { secrets: input.redactions } })
    ensureTime()

    const policy = checkInput(input.message)
    if (policy.action === "refuse") {
      push({ step: "policy", outcome: "refuse", detail: { rule: policy.rule } })
      return productResult({
        status: "refused",
        text: policy.text,
        stopReason: "policy_refused",
        sources: [],
        nextAction: { type: "none", message: null },
        steps,
        modelCalls,
      })
    }
    if (policy.action === "escalate") {
      push({ step: "policy", outcome: "escalate", detail: { rule: policy.rule } })
      return productResult({
        status: "escalated",
        text: policy.text,
        stopReason: "policy_escalated",
        sources: [],
        nextAction: { type: "human_support", message: SUPPORT_NEXT },
        steps,
        modelCalls,
      })
    }
    push({ step: "policy", outcome: "allow" })

    const memory = input.memory ?? emptyMemory()
    const intent = classifyIntent(input.message)
    push({ step: "route", outcome: intent.kind === "conversation" ? `conversation:${intent.scope}` : intent.kind })
    if (intent.kind !== "docs_question") {
      const reply = replyFor(intent, memory, input.history)
      return productResult({
        status: reply.status,
        text: reply.text,
        stopReason: reply.stopReason,
        sources: [],
        nextAction: { type: "none", message: null },
        steps,
        modelCalls,
      })
    }

    let query = input.message
    if (needsRewrite(input.message, input.history)) {
      try {
        ensureTime()
        if (modelCalls >= limits.maxModelCalls) throw new ModelTimeoutError()
        modelCalls += 1
        const rewritten = await deps.completeJson({
          system: REWRITE_SYSTEM,
          user: rewriteUser(input.message, input.history),
          schema: rewriteSchema,
          timeoutMs: remaining(),
        })
        query = rewritten.query
        push({ step: "rewrite", outcome: "rewritten" })
      } catch (error) {
        if (error instanceof ModelTimeoutError && modelCalls >= limits.maxModelCalls) throw error
        if (
          error instanceof ModelTimeoutError ||
          error instanceof ModelOutputError ||
          error instanceof DependencyError
        ) {
          if (error instanceof DependencyError && !config.groqApiKey) throw error
          query = input.message
          push({ step: "rewrite", outcome: "skipped" })
        } else {
          throw error
        }
      }
    } else {
      const hadUser = input.history.some((turn) => turn.role === "user")
      push({ step: "rewrite", outcome: hadUser ? "standalone" : "no_history" })
    }

    const channel = memory.facts.channel
    if (channel && mentionsConnect(input.message) && !query.toLowerCase().includes(channel)) {
      query = `${query} ${channel}`
      push({ step: "memory", outcome: "used_channel", detail: { channel } })
    }

    let retrievals = 0
    const search = async (text: string): Promise<EvidenceItem[]> => {
      ensureTime()
      if (retrievals >= limits.maxRetrievals) return []
      retrievals += 1
      const vector = await deps.embed(text.slice(0, 2000))
      const hits = await deps.search(vector, config.retrieval.topK)
      const kept = hits.filter((hit) => hit.score >= config.retrieval.lowScore)
      push({
        step: "retrieve",
        outcome: kept.length > 0 ? "kept" : "below_floor",
        detail: { kept: kept.length, topScore: roundScore(hits[0]?.score ?? 0) },
      })
      return kept
    }

    let pack = await search(query)
    let assessment = await assess(input.message, query, pack, deps, modelCalls, push, ensureTime, remaining, channel)
    modelCalls = assessment.modelCalls

    if (
      (assessment.verdict === "none" || assessment.verdict === "partial") &&
      assessment.refinedQuery &&
      retrievals < limits.maxRetrievals
    ) {
      const second = await search(assessment.refinedQuery)
      if ((second[0]?.score ?? 0) > (pack[0]?.score ?? 0)) pack = second
      assessment = await assess(input.message, query, pack, deps, modelCalls, push, ensureTime, remaining, channel)
      modelCalls = assessment.modelCalls
    }

    if (shouldExpand(input.message, pack, assessment.verdict)) {
      const best = pack[0]
      if (best && limits.maxSectionExpansions > 0) {
        ensureTime()
        const extra = await deps.expand(best.documentId, best.ordinal)
        const seen = new Set(pack.map((item) => item.chunkId))
        let added = 0
        for (const item of extra) {
          if (seen.has(item.chunkId)) continue
          pack.push({ ...item, score: best.score })
          seen.add(item.chunkId)
          added += 1
        }
        push({ step: "expand_section", outcome: added > 0 ? "added" : "none", detail: { added } })
      }
    }

    if (assessment.verdict === "ambiguous") {
      return productResult({
        status: "clarification_needed",
        text: CLARIFY,
        stopReason: "needs_clarification",
        sources: [],
        nextAction: { type: "clarify", message: CLARIFY },
        steps,
        modelCalls,
      })
    }

    if (assessment.verdict === "none" || pack.length === 0) {
      return productResult({
        status: "refused",
        text: NO_EVIDENCE,
        stopReason: "no_evidence",
        sources: [],
        nextAction: { type: "none", message: null },
        steps,
        modelCalls,
      })
    }

    const cap: "answered" | "partial" = assessment.verdict === "sufficient" ? "answered" : "partial"
    const drafted = await draftAnswer({
      message: input.message,
      history: input.history,
      pack,
      verdict: assessment.verdict,
      missing: assessment.missing,
      deps,
      modelCalls,
      push,
      ensureTime,
      remaining,
    })
    modelCalls = drafted.modelCalls
    if (!drafted.ok) {
      return productResult({
        status: "refused",
        text: UNVERIFIED,
        stopReason: "unverified_draft",
        sources: [],
        nextAction: { type: "none", message: null },
        steps,
        modelCalls,
      })
    }

    const status: "answered" | "partial" =
      cap === "partial" || drafted.proposedStatus === "partial" ? "partial" : "answered"
    let text = drafted.text
    if (cap === "partial" && assessment.missing && !text.includes(assessment.missing)) {
      text = `${text}\n\nThe docs do not establish: ${assessment.missing}`
    }

    if (input.redactions) text = `${text}

${REDACTION_NOTICE}`
    return productResult({
      status,
      text,
      stopReason:
        assessment.verdict === "conflict"
          ? "conflict_disclosed"
          : status === "answered"
            ? "verified"
            : "verified_partial",
      sources: drafted.sources,
      nextAction: nextActionFor(status, assessment.verdict, input.message),
      steps,
      modelCalls,
    })
  } catch (error) {
    if (error instanceof ModelTimeoutError) {
      return failureResult(504, "model_timeout", "The assistant took too long. Try again.", "timeout", steps, modelCalls)
    }
    if (error instanceof ModelOutputError) {
      return failureResult(
        502,
        "invalid_model_output",
        "The assistant could not produce a checkable answer. Try again.",
        "invalid_output",
        steps,
        modelCalls,
      )
    }
    if (error instanceof DependencyError) {
      return failureResult(
        503,
        "dependency_down",
        "The assistant is temporarily unavailable. Try again.",
        "dependency_down",
        steps,
        modelCalls,
      )
    }
    throw error
  }
}

async function assess(
  message: string,
  query: string,
  pack: EvidenceItem[],
  deps: HarnessDeps,
  modelCalls: number,
  push: (event: TraceEvent) => void,
  ensureTime: () => void,
  remaining: () => number,
  knownChannel: string | null,
): Promise<Assessment> {
  if (ambiguousConnect(message, knownChannel)) {
    push({ step: "judge", outcome: "ambiguous_by_rule" })
    return { verdict: "ambiguous", missing: null, refinedQuery: null, modelCalls }
  }
  if (pack.length === 0 || percentMissing(message, pack)) {
    push({ step: "judge", outcome: pack.length === 0 ? "none" : "number_not_in_docs" })
    return { verdict: "none", missing: null, refinedQuery: null, modelCalls }
  }

  const top = pack[0]!.score
  const second = pack[1]
  const maybeConflict =
    second !== undefined && second.score >= config.retrieval.highScore && second.documentId !== pack[0]!.documentId

  if (top >= config.retrieval.highScore && !maybeConflict) {
    push({ step: "judge", outcome: "sufficient_by_score", detail: { topScore: roundScore(top) } })
    return { verdict: "sufficient", missing: null, refinedQuery: null, modelCalls }
  }

  if (modelCalls >= config.harness.maxModelCalls) {
    push({ step: "judge", outcome: "skipped_budget" })
    return { verdict: "partial", missing: "The evidence check was cut short.", refinedQuery: null, modelCalls }
  }

  ensureTime()
  const judged = await deps.completeJson({
    system: JUDGE_SYSTEM,
    user: judgeUser(query, pack),
    schema: judgeSchema,
    timeoutMs: remaining(),
  })
  push({ step: "judge", outcome: judged.verdict })
  return { ...judged, modelCalls: modelCalls + 1 }
}

async function draftAnswer(input: {
  message: string
  history: HistoryMessage[]
  pack: EvidenceItem[]
  verdict: Verdict
  missing: string | null
  deps: HarnessDeps
  modelCalls: number
  push: (event: TraceEvent) => void
  ensureTime: () => void
  remaining: () => number
  errors?: string[]
  repairs?: number
}): Promise<
  | { ok: true; text: string; proposedStatus: "answered" | "partial"; sources: SourceCitation[]; modelCalls: number }
  | { ok: false; modelCalls: number }
> {
  const repairs = input.repairs ?? 0
  if (input.modelCalls >= config.harness.maxModelCalls) {
    return { ok: false, modelCalls: input.modelCalls }
  }
  input.ensureTime()
  const modelCalls = input.modelCalls + 1
  const draft = await input.deps.completeJson({
    system: DRAFT_SYSTEM,
    user: draftUser({
      message: input.message,
      history: input.history,
      pack: input.pack,
      verdict: input.verdict,
      missing: input.missing,
      errors: input.errors,
    }),
    schema: draftSchema,
    timeoutMs: input.remaining(),
  })
  input.push({ step: "draft", outcome: input.errors ? "repair" : "ok" })

  const checked = checkAnswer({
    text: draft.text,
    quotes: draft.quotes satisfies DraftQuote[],
    pack: input.pack,
    question: input.message,
    allowedHosts: [new URL(config.docs.siteOrigin).host],
  })
  if (checked.errors.length > 0) {
    input.push({ step: "verify", outcome: checked.sources.length === 0 ? "unbound" : "rejected", detail: { problems: checked.errors.length } })
    if (repairs < config.harness.maxRepairs) {
      return draftAnswer({
        ...input,
        modelCalls,
        errors: checked.errors,
        repairs: repairs + 1,
      })
    }
    return { ok: false, modelCalls }
  }

  input.push({ step: "verify", outcome: "bound", detail: { quotes: checked.sources.length } })
  return {
    ok: true,
    text: checked.text,
    proposedStatus: draft.proposedStatus,
    sources: checked.sources,
    modelCalls,
  }
}

function nextActionFor(status: "answered" | "partial", verdict: Verdict, message: string): NextAction {
  if (status === "answered") return { type: "none", message: null }
  if (verdict === "conflict" && /\b(price|pricing|credit|plan|limit|billing)\b/i.test(message)) {
    return { type: "human_support", message: SUPPORT_NEXT }
  }
  if (verdict === "conflict") {
    return {
      type: "documentation",
      message: "The sources disagree. Read both before you change a production setting.",
    }
  }
  return { type: "documentation", message: "The sources below cover only part of this." }
}
