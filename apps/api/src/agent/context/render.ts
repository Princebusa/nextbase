import type { EvidenceItem, HistoryMessage } from "../../domain.js"
import type { ConversationMemory } from "../memory/types.js"
import { estimateTokens, truncateToTokens } from "./budget.js"

export function chunkTag(item: EvidenceItem, body: string, withToc: boolean): string {
  const outline = withToc && item.toc && item.toc.length > 0 ? ` toc="${item.toc.join(" | ")}"` : ""
  return `<chunk id="${item.chunkId}" title="${item.title}" section="${item.section}"${outline}>\n${body}\n</chunk>`
}

// Facts the user stated and what was already discussed. This is context about the user, never evidence.
export function renderMemory(memory: ConversationMemory, maxTokens: number): string {
  const { channel, byok, lastTopic } = memory.facts
  const lines: string[] = []
  if (channel) lines.push(`- The user is working with ${channel}.`)
  if (byok) lines.push("- The user uses their own API key (BYOK).")
  if (lastTopic) lines.push(`- The last documented topic was "${lastTopic.title}".`)

  const earlier = memory.ledger.filter((entry) => entry.status !== "conversation").slice(-4)
  if (earlier.length > 0) {
    lines.push("- Earlier questions in this chat:")
    for (const entry of earlier) lines.push(`  ${entry.turn}. ${entry.question}`)
  }

  if (lines.length === 0) return ""
  return truncateToTokens(`Conversation memory (what the user said earlier, not evidence):\n${lines.join("\n")}`, maxTokens)
}

// Newest turns win. Older turns are dropped whole when the budget runs out.
export function renderTurns(
  history: HistoryMessage[],
  maxTokens: number,
  perTurnChars: number,
): { text: string; included: number } {
  const picked: string[] = []
  let used = 0
  for (const turn of [...history].reverse()) {
    const line = `${turn.role}: ${turn.content.slice(0, perTurnChars)}`
    const cost = estimateTokens(line)
    if (used + cost > maxTokens) break
    picked.unshift(line)
    used += cost
  }
  return { text: picked.join("\n"), included: picked.length }
}
