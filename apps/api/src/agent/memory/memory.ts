import { z } from "zod"
import type { SourceCitation } from "../../domain.js"
import {
  CHANNELS,
  type Channel,
  type ConversationMemory,
  type LedgerEntry,
  type LedgerStatus,
  type MemoryFacts,
  type MemoryStore,
} from "./types.js"

const LEDGER_LIMIT = 30
const QUESTION_LIMIT = 160

export function emptyMemory(): ConversationMemory {
  return { version: 1, turns: 0, facts: { channel: null, byok: false, lastTopic: null }, ledger: [] }
}

const memorySchema = z.object({
  version: z.literal(1),
  turns: z.number().int().min(0),
  facts: z.object({
    channel: z.enum(CHANNELS).nullable(),
    byok: z.boolean(),
    lastTopic: z.object({ title: z.string(), url: z.string() }).nullable(),
  }),
  ledger: z.array(
    z.object({
      turn: z.number().int(),
      question: z.string(),
      status: z.enum(["answered", "partial", "refused", "escalated", "clarification_needed", "conversation"]),
      topic: z.string().nullable(),
    }),
  ),
})

// A corrupt or older row must never break a chat turn. Fall back to an empty memory.
export function parseMemory(raw: unknown): ConversationMemory {
  const parsed = memorySchema.safeParse(raw)
  return parsed.success ? parsed.data : emptyMemory()
}

// The channel the user names. If they name two, we do not guess.
export function channelIn(message: string): Channel | null {
  const found = CHANNELS.filter((channel) => new RegExp(`\\b${channel}\\b`, "i").test(message))
  return found.length === 1 ? found[0]! : null
}

export function extractFacts(message: string, previous: MemoryFacts): MemoryFacts {
  return {
    ...previous,
    channel: channelIn(message) ?? previous.channel,
    byok: previous.byok || /\bbyok\b|\bbring your own (api )?key\b|\bmy own (api )?key\b/i.test(message),
  }
}

export function recordTurn(
  memory: ConversationMemory,
  turn: { question: string; status: LedgerStatus; sources: SourceCitation[] },
): ConversationMemory {
  const first = turn.sources[0]
  const topic = first ? first.title : null
  const entry: LedgerEntry = {
    turn: memory.turns + 1,
    question: turn.question.replace(/\s+/g, " ").trim().slice(0, QUESTION_LIMIT),
    status: turn.status,
    topic,
  }

  const facts = extractFacts(turn.question, memory.facts)
  if (first) facts.lastTopic = { title: first.title, url: first.url }

  return {
    version: 1,
    turns: entry.turn,
    facts,
    ledger: [...memory.ledger, entry].slice(-LEDGER_LIMIT),
  }
}

export function createInMemoryStore(): MemoryStore {
  const rows = new Map<string, ConversationMemory>()
  return {
    async load(conversationId) {
      return rows.get(conversationId) ?? emptyMemory()
    },
    async save(conversationId, memory) {
      rows.set(conversationId, memory)
    },
  }
}
