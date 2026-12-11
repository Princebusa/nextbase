import type { AnswerStatus } from "../../domain.js"

// What the agent remembers about one conversation, beyond the raw transcript.
// Everything here is derived by rules from the user's own words and from the agent's verified results,
// so memory can never contain a product fact the docs did not support.

export const CHANNELS = ["telegram", "discord", "whatsapp"] as const
export type Channel = (typeof CHANNELS)[number]

export type MemoryFacts = {
  channel: Channel | null
  byok: boolean
  lastTopic: { title: string; url: string } | null
}

export type LedgerStatus = AnswerStatus | "conversation"

export type LedgerEntry = {
  turn: number
  question: string
  status: LedgerStatus
  topic: string | null
}

export type ConversationMemory = {
  version: 1
  turns: number
  facts: MemoryFacts
  ledger: LedgerEntry[]
}

// Persistence port. The Postgres implementation lives in db/; tests use the in-memory one.
export interface MemoryStore {
  load(conversationId: string): Promise<ConversationMemory>
  save(conversationId: string, memory: ConversationMemory): Promise<void>
}
