// Replies for messages that are not docs questions. They are built from the conversation memory and the
// transcript, or are fixed text. They make no product claim, so they need no citation and no model call.
import type { AnswerStatus, HistoryMessage } from "../../domain.js"
import type { ConversationMemory, LedgerEntry } from "../memory/types.js"
import type { Intent, RecallScope } from "./intent.js"

export const OUT_OF_SCOPE_TEXT =
  "I can only help with Ampere: setting up, connecting, and running your assistant. Ask me about that and I'll answer from the docs."

const GREETING_TEXT =
  "Hi. I answer questions about Ampere and OpenClaw hosting from the public documentation, and I tell you when the docs don't cover something. What are you trying to set up?"
const THANKS_TEXT = "You're welcome. Ask another question whenever you want."
const CAPABILITIES_TEXT =
  "I answer questions about Ampere and OpenClaw hosting using only the public docs, and I show the exact passage each answer comes from. I can't see your account, wallet, or billing. For those I point you to Ampere support. I also remember what we discussed in this chat."
const IDENTITY_TEXT = "I'm the Ampere support assistant. I only answer from Ampere's public documentation."

const RECALL_LIMIT = 8

function outcome(status: AnswerStatus, topic: string | null): string {
  switch (status) {
    case "answered":
      return topic ? `I answered it from the docs (${topic}).` : "I answered it from the docs."
    case "partial":
      return "The docs covered only part of it."
    case "refused":
      return "The docs I searched did not cover it."
    case "escalated":
      return "I sent it to Ampere support because it needs your account."
    case "clarification_needed":
      return "I asked you for a detail."
    default:
      return ""
  }
}

function asked(memory: ConversationMemory): LedgerEntry[] {
  return memory.ledger.filter((entry) => entry.status !== "conversation")
}

function line(entry: LedgerEntry): string {
  return `"${entry.question}"`
}

function known(memory: ConversationMemory): string {
  const { channel, byok } = memory.facts
  const parts = [channel ? `you're working with ${channel[0]!.toUpperCase()}${channel.slice(1)}` : "", byok ? "you use your own API key" : ""]
  const filled = parts.filter(Boolean)
  return filled.length > 0 ? `I also remember that ${filled.join(" and ")}.` : ""
}

function join(...parts: string[]): string {
  return parts.filter(Boolean).join(" ")
}

function recall(scope: RecallScope, memory: ConversationMemory, history: HistoryMessage[]): string {
  const entries = asked(memory)

  if (scope === "repeat_answer") {
    const last = [...history].reverse().find((turn) => turn.role === "assistant")
    return last ? `Here is my last answer again: ${last.content.slice(0, 700)}` : "I haven't answered anything yet in this chat."
  }

  if (entries.length === 0) {
    return "This is the start of our conversation, so I don't have an earlier question yet. Ask me about Ampere and I'll answer from the docs."
  }

  const last = entries[entries.length - 1]!

  if (scope === "last_question") {
    return join(`Your last question was ${line(last)}.`, outcome(last.status, last.topic))
  }

  if (scope === "all_questions") {
    const shown = entries.slice(-RECALL_LIMIT)
    const numbered = shown.map((entry, index) => `${index + 1}. ${entry.question}`).join("\n")
    const older = entries.length - shown.length
    return [
      `So far in this chat you asked:\n${numbered}`,
      older > 0 ? `(${older} earlier ${older === 1 ? "question" : "questions"} not listed.)` : "",
      known(memory),
    ]
      .filter(Boolean)
      .join("\n\n")
  }

  return join(
    `Yes. I keep this conversation's context. Your last question was ${line(last)}.`,
    outcome(last.status, last.topic),
    known(memory),
    "Ask a follow-up and I'll use it.",
  )
}

export type Reply = { text: string; stopReason: "conversation_answer" | "out_of_scope"; status: AnswerStatus }

export function replyFor(intent: Exclude<Intent, { kind: "docs_question" }>, memory: ConversationMemory, history: HistoryMessage[]): Reply {
  switch (intent.kind) {
    case "greeting":
      return { text: GREETING_TEXT, stopReason: "conversation_answer", status: "conversation" }
    case "thanks":
      return { text: THANKS_TEXT, stopReason: "conversation_answer", status: "conversation" }
    case "capabilities":
      return { text: CAPABILITIES_TEXT, stopReason: "conversation_answer", status: "conversation" }
    case "identity":
      return { text: IDENTITY_TEXT, stopReason: "conversation_answer", status: "conversation" }
    case "out_of_scope":
      return { text: OUT_OF_SCOPE_TEXT, stopReason: "out_of_scope", status: "refused" }
    case "conversation":
      return { text: recall(intent.scope, memory, history), stopReason: "conversation_answer", status: "conversation" }
  }
}
