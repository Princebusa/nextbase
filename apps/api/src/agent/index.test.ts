import { describe, expect, test } from "bun:test"
import type { EvidenceItem } from "../domain.js"
import { createAgent } from "./index.js"
import { createInMemoryStore } from "./memory/memory.js"

const telegram: EvidenceItem = {
  chunkId: "chk_telegram",
  documentId: "core-features/telegram",
  title: "Telegram",
  section: "Setup",
  url: "https://docs.ampere.sh/docs/core-features/telegram",
  content: "Create a bot with @BotFather, copy the token, paste it into Channels > Telegram, verify and save.",
  score: 0.91,
  ordinal: 2,
}

const harness = {
  now: () => Date.now(),
  embed: async () => [1],
  expand: async () => [],
  search: async () => [telegram],
  completeJson: async () => ({
    text: "Create a bot with @BotFather, then paste the token into Channels > Telegram.",
    proposedStatus: "answered" as const,
    quotes: [{ chunkId: telegram.chunkId, quote: "Create a bot with @BotFather, copy the token" }],
  }),
}

describe("agent facade", () => {
  test("remembers each answered turn in the conversation memory", async () => {
    const memory = createInMemoryStore()
    const agent = createAgent({ harness, memory })
    await agent.respond({ conversationId: "conv_1", message: "How do I connect Telegram?", history: [] })

    const saved = await memory.load("conv_1")
    expect(saved.turns).toBe(1)
    expect(saved.facts.channel).toBe("telegram")
    expect(saved.facts.lastTopic?.title).toBe("Telegram")
    expect(saved.ledger[0]?.status).toBe("answered")
  })

  test("a broken memory store never fails the turn", async () => {
    const agent = createAgent({
      harness,
      memory: {
        load: async () => {
          throw new Error("db down")
        },
        save: async () => {
          throw new Error("db down")
        },
      },
    })
    const result = await agent.respond({ conversationId: "conv_2", message: "How do I connect Telegram?", history: [] })
    expect(result.ok).toBe(true)
  })
})
