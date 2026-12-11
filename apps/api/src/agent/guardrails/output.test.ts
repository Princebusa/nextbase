import { describe, expect, test } from "bun:test"
import type { EvidenceItem } from "../../domain.js"
import { checkAnswer, sanitizeAnswer, verifyQuotes } from "./output.js"

const chunk: EvidenceItem = {
  chunkId: "chk_telegram",
  documentId: "core-features/telegram",
  title: "Telegram",
  section: "Setup",
  url: "https://docs.ampere.sh/docs/core-features/telegram",
  content: "Create a bot with @BotFather, copy the token, paste it into Channels > Telegram. Plans start at $39 per month with 20,000 credits.",
  score: 0.9,
  ordinal: 1,
}

const quote = { chunkId: chunk.chunkId, quote: "copy the token, paste it into Channels > Telegram" }
const base = { quotes: [quote], pack: [chunk], question: "How do I connect Telegram?", allowedHosts: ["docs.ampere.sh"] }

describe("citation verifier", () => {
  test("keeps a quote that appears in the chunk", () => {
    const result = verifyQuotes([quote], [chunk])
    expect(result.errors).toEqual([])
    expect(result.sources).toHaveLength(1)
  })

  test("drops a quote the chunk does not contain", () => {
    const result = verifyQuotes([{ chunkId: chunk.chunkId, quote: "Ampere guarantees 99.99% uptime" }], [chunk])
    expect(result.sources).toEqual([])
    expect(result.errors.length).toBeGreaterThan(0)
  })
})

describe("answer checks", () => {
  test("passes a grounded answer", () => {
    const result = checkAnswer({ ...base, text: "Copy the bot token and paste it into Channels > Telegram." })
    expect(result.errors).toEqual([])
    expect(result.sources).toHaveLength(1)
  })

  test("rejects a price that is not in the cited passage", () => {
    const result = checkAnswer({ ...base, text: "Paste the token into Telegram. The plan costs $49 per month." })
    expect(result.errors.join(" ")).toContain("$49")
  })

  test("accepts a price that is in the cited passage", () => {
    const result = checkAnswer({ ...base, text: "Plans start at $39 per month with 20,000 credits." })
    expect(result.errors).toEqual([])
  })

  test("rejects links that are not documented", () => {
    const result = checkAnswer({ ...base, text: "Paste the token. See https://evil.example/guide for more." })
    expect(result.errors.join(" ")).toContain("evil.example")
  })

  test("rejects claims of acting on the account", () => {
    const result = checkAnswer({ ...base, text: "I've checked your account and pasted the token." })
    expect(result.errors.join(" ")).toContain("account")
  })

  test("one bad quote does not sink an answer that still has a verified one", () => {
    const result = checkAnswer({
      ...base,
      quotes: [quote, { chunkId: chunk.chunkId, quote: "this sentence is not in the passage at all" }],
      text: "Copy the bot token and paste it into Channels > Telegram.",
    })
    expect(result.errors).toEqual([])
    expect(result.sources).toHaveLength(1)
    expect(result.droppedQuotes).toBe(1)
  })

  test("needs at least one verified quote", () => {
    const result = checkAnswer({ ...base, quotes: [], text: "Paste the token." })
    expect(result.errors.length).toBeGreaterThan(0)
  })
})

describe("sanitizer", () => {
  test("strips chunk ids and markdown", () => {
    expect(sanitizeAnswer("**Paste** the `token` (chk_1234abcd) into Telegram .")).toBe("Paste the token into Telegram.")
  })
})
