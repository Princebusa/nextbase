import { describe, expect, test } from "bun:test"
import type { EvidenceItem } from "../../domain.js"
import { verifyQuotes } from "./output.js"

const chunk: EvidenceItem = {
  chunkId: "chk_telegram",
  documentId: "core-features/telegram",
  title: "Telegram",
  section: "Setup",
  url: "https://docs.ampere.sh/docs/core-features/telegram",
  content: "Create a bot with @BotFather, copy the token, paste it into Channels > Telegram.",
  score: 0.9,
  ordinal: 1,
}

describe("citation verifier", () => {
  test("keeps a quote that appears in the chunk", () => {
    const result = verifyQuotes(
      [{ chunkId: chunk.chunkId, quote: "copy the token, paste it into Channels > Telegram" }],
      [chunk],
    )
    expect(result.errors).toEqual([])
    expect(result.sources).toHaveLength(1)
  })

  test("drops a quote the chunk does not contain", () => {
    const result = verifyQuotes([{ chunkId: chunk.chunkId, quote: "Ampere guarantees 99.99% uptime" }], [chunk])
    expect(result.sources).toEqual([])
    expect(result.errors.length).toBeGreaterThan(0)
  })
})
