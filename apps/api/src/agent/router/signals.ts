import type { EvidenceItem, HistoryMessage } from "../../domain.js"

export function needsRewrite(message: string, history: HistoryMessage[]): boolean {
  const priorUsers = history.filter((turn) => turn.role === "user")
  if (priorUsers.length === 0) return false
  if (message.length <= 120) return true
  return /\b(it|that|this|those|them|the token|the same)\b/i.test(message)
}

export function ambiguousConnect(message: string): boolean {
  if (/\b(telegram|discord|whatsapp|slack)\b/i.test(message)) return false
  return /\bconnect\b/i.test(message) && /\b(bot|channel|assistant)\b/i.test(message)
}

export function percentMissing(message: string, pack: EvidenceItem[]): boolean {
  const percents = message.match(/\d+(?:\.\d+)?%/g)
  if (!percents) return false
  const haystack = pack.map((item) => item.content).join("\n")
  return percents.some((value) => !haystack.includes(value))
}

export function shouldExpand(message: string, pack: EvidenceItem[], verdict: string): boolean {
  if (verdict !== "sufficient" && verdict !== "partial" && verdict !== "conflict") return false
  if (!/\bhow (do|can|to)\b|\bset ?up\b|\bsteps to\b/i.test(message)) return false
  const best = pack[0]
  if (!best) return false
  return !/(^|\n)\s*(\d+\.|[-*])\s+\S/.test(best.content)
}
