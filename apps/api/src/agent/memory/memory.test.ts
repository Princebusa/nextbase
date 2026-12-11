import { describe, expect, test } from "bun:test"
import { channelIn, emptyMemory, extractFacts, parseMemory, recordTurn } from "./memory.js"

const source = { chunkId: "c1", title: "Telegram", section: "Setup", url: "https://docs.ampere.sh/docs/telegram", quote: "x".repeat(20) }

describe("memory facts", () => {
  test("remembers the channel the user names", () => {
    expect(channelIn("I want to connect Telegram")).toBe("telegram")
    expect(extractFacts("telegram please", emptyMemory().facts).channel).toBe("telegram")
  })

  test("does not guess when two channels are named", () => {
    expect(channelIn("Telegram or Discord?")).toBeNull()
  })

  test("keeps the earlier channel when a later message names none", () => {
    const facts = extractFacts("how do I pair it", { ...emptyMemory().facts, channel: "discord" })
    expect(facts.channel).toBe("discord")
  })

  test("notes bring-your-own-key", () => {
    expect(extractFacts("I use my own API key", emptyMemory().facts).byok).toBe(true)
  })
})

describe("turn ledger", () => {
  test("records each turn with its outcome and topic", () => {
    const memory = recordTurn(emptyMemory(), { question: "How do I connect Telegram?", status: "answered", sources: [source] })
    expect(memory.turns).toBe(1)
    expect(memory.ledger[0]).toMatchObject({ turn: 1, status: "answered", topic: "Telegram" })
    expect(memory.facts.lastTopic?.title).toBe("Telegram")
    expect(memory.facts.channel).toBe("telegram")
  })

  test("caps the ledger at the most recent turns", () => {
    let memory = emptyMemory()
    for (let index = 0; index < 40; index += 1) {
      memory = recordTurn(memory, { question: `question ${index}`, status: "refused", sources: [] })
    }
    expect(memory.turns).toBe(40)
    expect(memory.ledger).toHaveLength(30)
    expect(memory.ledger[0]?.question).toBe("question 10")
  })

  test("an unsupported turn does not replace the last topic", () => {
    const first = recordTurn(emptyMemory(), { question: "Telegram setup", status: "answered", sources: [source] })
    const second = recordTurn(first, { question: "something else", status: "refused", sources: [] })
    expect(second.facts.lastTopic?.title).toBe("Telegram")
  })
})

describe("memory parsing", () => {
  test("a corrupt row falls back to an empty memory", () => {
    expect(parseMemory({ nonsense: true })).toEqual(emptyMemory())
    expect(parseMemory(null)).toEqual(emptyMemory())
  })
})
