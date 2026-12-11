// Context builder. Turns the parts of a turn (question, memory, recent turns, evidence) into the prompt
// for one model call, inside a token budget. Every call site goes through here, so the budget rules,
// the priority order, and the report of what was left out live in exactly one place.
import type { EvidenceItem, HistoryMessage } from "../../domain.js"
import type { ConversationMemory } from "../memory/types.js"
import { estimateTokens, truncateToTokens, type ContextBudget, type ContextReport } from "./budget.js"
import { DRAFT_SYSTEM, JUDGE_SYSTEM, REWRITE_SYSTEM } from "./prompts.js"
import { chunkTag, renderMemory, renderTurns } from "./render.js"

export type BuiltContext = {
  system: string
  user: string
  report: ContextReport
  // The chunks the model actually saw. Quotes are verified against exactly these.
  used: EvidenceItem[]
}

const TURN_CHARS = 500

export function buildRewriteContext(
  input: { message: string; history: HistoryMessage[]; memory: ConversationMemory },
  budget: ContextBudget,
): BuiltContext {
  const turns = renderTurns(input.history, budget.historyTokens, 400)
  const memory = renderMemory(input.memory, budget.memoryTokens)
  const user = [
    memory,
    turns.text ? `Conversation:\n${turns.text}` : "",
    `Latest user message:\n${input.message}`,
  ]
    .filter(Boolean)
    .join("\n\n")

  return {
    system: REWRITE_SYSTEM,
    user,
    used: [],
    report: {
      tokens: estimateTokens(REWRITE_SYSTEM + user),
      chunksIncluded: 0,
      chunksDropped: 0,
      turnsIncluded: turns.included,
      memoryIncluded: memory !== "",
    },
  }
}

// The judge decides coverage only, so it reads the start of each chunk and skips the outline.
export function buildJudgeContext(input: { query: string; pack: EvidenceItem[] }, budget: ContextBudget): BuiltContext {
  const fixed = `Question: ${input.query}\n\nEvidence pack:\n`
  let remaining = budget.maxInputTokens - estimateTokens(JUDGE_SYSTEM + fixed)
  const used: EvidenceItem[] = []
  const blocks: string[] = []

  for (const item of input.pack) {
    const block = chunkTag(item, item.content.slice(0, budget.judgeChunkChars), false)
    const cost = estimateTokens(block)
    if (cost > remaining && used.length > 0) break
    blocks.push(block)
    used.push(item)
    remaining -= cost
  }

  const user = fixed + blocks.join("\n\n")
  return {
    system: JUDGE_SYSTEM,
    user,
    used,
    report: {
      tokens: estimateTokens(JUDGE_SYSTEM + user),
      chunksIncluded: used.length,
      chunksDropped: input.pack.length - used.length,
      turnsIncluded: 0,
      memoryIncluded: false,
    },
  }
}

// Priority when the prompt is too large: evidence, then memory, then recent turns.
// Recent turns are dropped first, memory next, and the lowest-ranked chunks last.
export function buildDraftContext(
  input: {
    message: string
    history: HistoryMessage[]
    memory: ConversationMemory
    pack: EvidenceItem[]
    verdict: string
    missing: string | null
    errors?: string[]
  },
  budget: ContextBudget,
): BuiltContext {
  const fixed = [
    `Question: ${input.message}`,
    `Judge verdict: ${input.verdict}`,
    input.missing ? `What the docs do not establish: ${input.missing}` : "",
    input.errors && input.errors.length > 0
      ? `The previous answer was rejected:\n${truncateToTokens(input.errors.join("\n"), 250)}\nFix every problem. Quote exact passages from the chunks.`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n")

  let memory = renderMemory(input.memory, budget.memoryTokens)
  let turns = renderTurns(input.history.slice(-2), budget.historyTokens, TURN_CHARS)
  const turnsBlock = () => (turns.text ? `Recent conversation (not evidence):\n${turns.text}` : "")

  const baseTokens = estimateTokens(DRAFT_SYSTEM + fixed)
  const evidenceRoom = () =>
    budget.maxInputTokens - baseTokens - estimateTokens(memory) - estimateTokens(turnsBlock())

  if (evidenceRoom() < budget.minEvidenceTokens) turns = { text: "", included: 0 }
  if (evidenceRoom() < budget.minEvidenceTokens) memory = ""

  let remaining = evidenceRoom()
  const used: EvidenceItem[] = []
  const blocks: string[] = []
  for (const item of input.pack) {
    let block = chunkTag(item, item.content, true)
    let cost = estimateTokens(block)
    if (cost > remaining) {
      if (used.length > 0) break
      // Always keep the best chunk, shortened to fit.
      block = chunkTag(item, truncateToTokens(item.content, Math.max(remaining - 40, 100)), true)
      cost = estimateTokens(block)
    }
    blocks.push(block)
    used.push(item)
    remaining -= cost
  }

  const user = [fixed, memory, turnsBlock(), `Evidence pack:\n${blocks.join("\n\n")}`].filter(Boolean).join("\n\n")
  return {
    system: DRAFT_SYSTEM,
    user,
    used,
    report: {
      tokens: estimateTokens(DRAFT_SYSTEM + user),
      chunksIncluded: used.length,
      chunksDropped: input.pack.length - used.length,
      turnsIncluded: turns.included,
      memoryIncluded: memory !== "",
    },
  }
}
