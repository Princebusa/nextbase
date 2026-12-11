import { describe, expect, test } from "bun:test"
import type { EvidenceItem } from "../../domain.js"
import { emptyMemory, extractFacts } from "../memory/memory.js"
import type { ContextBudget } from "./budget.js"
import { estimateTokens } from "./budget.js"
import { buildDraftContext, buildJudgeContext, buildRewriteContext } from "./builder.js"

const budget: ContextBudget = {
  maxInputTokens: 1200,
  memoryTokens: 100,
  historyTokens: 200,
  minEvidenceTokens: 500,
  judgeChunkChars: 300,
}

function chunk(id: string, size: number, score = 0.8): EvidenceItem {
  return {
    chunkId: id,
    documentId: "doc",
    title: "Telegram",
    section: "Setup",
    url: "https://docs.ampere.sh/docs/telegram",
    content: `${id} `.repeat(Math.ceil(size / (id.length + 1))).slice(0, size),
    score,
    ordinal: 1,
    toc: ["Setup", "Pairing"],
  }
}

const memory = (() => {
  const base = emptyMemory()
  return { ...base, facts: extractFacts("I use Telegram with my own API key", base.facts) }
})()

const history = [
  { role: "user" as const, content: "How do I connect Telegram?" },
  { role: "assistant" as const, content: "Create a bot with BotFather and paste the token." },
]

describe("draft context", () => {
  test("includes the question, memory, recent turns, and the evidence with its outline", () => {
    const built = buildDraftContext(
      { message: "Where is the token?", history, memory, pack: [chunk("a", 400)], verdict: "sufficient", missing: null },
      budget,
    )
    expect(built.user).toContain("Question: Where is the token?")
    expect(built.user).toContain("working with telegram")
    expect(built.user).toContain("Recent conversation")
    expect(built.user).toContain('toc="Setup | Pairing"')
    expect(built.report).toMatchObject({ chunksIncluded: 1, chunksDropped: 0, memoryIncluded: true, turnsIncluded: 2 })
  })

  test("drops the lowest-ranked chunks when evidence does not fit, and reports it", () => {
    const pack = [chunk("a", 1600, 0.9), chunk("b", 1600, 0.8), chunk("c", 1600, 0.7)]
    const built = buildDraftContext(
      { message: "q", history: [], memory: emptyMemory(), pack, verdict: "sufficient", missing: null },
      budget,
    )
    expect(built.used.map((item) => item.chunkId)).toEqual(["a", "b"])
    expect(built.report.chunksDropped).toBe(1)
    expect(built.report.tokens).toBeLessThanOrEqual(budget.maxInputTokens + 50)
  })

  test("sacrifices recent turns, then memory, before evidence", () => {
    const tight = { ...budget, maxInputTokens: 700 }
    const built = buildDraftContext(
      { message: "q", history, memory, pack: [chunk("a", 1800)], verdict: "sufficient", missing: null },
      tight,
    )
    expect(built.report.turnsIncluded).toBe(0)
    expect(built.report.memoryIncluded).toBe(false)
    expect(built.used.map((item) => item.chunkId)).toEqual(["a"])
  })

  test("always keeps the best chunk, shortened if it must", () => {
    const tiny = { ...budget, maxInputTokens: 600, minEvidenceTokens: 100 }
    const built = buildDraftContext(
      { message: "q", history: [], memory: emptyMemory(), pack: [chunk("a", 6000)], verdict: "sufficient", missing: null },
      tiny,
    )
    expect(built.used).toHaveLength(1)
    expect(estimateTokens(built.user)).toBeLessThan(700)
  })

  test("passes rejection reasons to a repair attempt", () => {
    const built = buildDraftContext(
      { message: "q", history: [], memory: emptyMemory(), pack: [chunk("a", 300)], verdict: "sufficient", missing: null, errors: ["Quote is not in chunk a."] },
      budget,
    )
    expect(built.user).toContain("Quote is not in chunk a.")
  })
})

describe("judge and rewrite context", () => {
  test("the judge reads a short slice of each chunk and no outline", () => {
    const built = buildJudgeContext({ query: "q", pack: [chunk("a", 2000)] }, budget)
    expect(built.user).not.toContain("toc=")
    expect(built.user.length).toBeLessThan(700)
  })

  test("the rewriter gets memory and recent turns to resolve pronouns", () => {
    const built = buildRewriteContext({ message: "where do I get it", history, memory }, budget)
    expect(built.user).toContain("working with telegram")
    expect(built.user).toContain("How do I connect Telegram?")
    expect(built.user).toContain("Latest user message:\nwhere do I get it")
  })
})
