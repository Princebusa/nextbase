import type { AnswerLabel, AnswerStatus, NextAction, SourceCitation, StopReason, TraceEvent } from "../../domain.js"
import { SUPPORT_NEXT } from "../guardrails/input.js"

export const LABELS: Record<AnswerStatus, AnswerLabel> = {
  answered: "Supported",
  partial: "Partially supported",
  refused: "Not documented",
  escalated: "Needs a person",
  clarification_needed: "Need a detail",
  conversation: "From this chat",
}

export const NO_EVIDENCE = "The Ampere docs I searched do not establish the answer to that. I don't want to guess."
export const UNVERIFIED =
  "I found related documentation, but I couldn't tie a reliable quote to an answer. I don't want to guess."
export const CLARIFY = "Which channel do you want to connect: Telegram, Discord, or WhatsApp?"

export const NO_ACTION: NextAction = { type: "none", message: null }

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

export function productResult(input: {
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

export function failureResult(input: {
  statusCode: 502 | 503 | 504
  code: string
  message: string
  stopReason: StopReason
  steps: TraceEvent[]
  modelCalls: number
}): HarnessResult {
  return {
    ok: false,
    statusCode: input.statusCode,
    code: input.code,
    message: input.message,
    sources: [],
    terminal: "failed",
    stopReason: input.stopReason,
    steps: input.steps,
    modelCalls: input.modelCalls,
  }
}

export function nextActionFor(status: "answered" | "partial", verdict: string, message: string): NextAction {
  if (status === "answered") return NO_ACTION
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

export function roundScore(score: number): number {
  if (!Number.isFinite(score)) return 0
  return Math.round(score * 100) / 100
}
