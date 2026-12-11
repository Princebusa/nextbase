// Token accounting for prompt assembly. A 4-characters-per-token estimate is enough to keep prompts
// inside a provider's per-minute limit without shipping a tokenizer.

export type ContextBudget = {
  maxInputTokens: number
  memoryTokens: number
  historyTokens: number
  minEvidenceTokens: number
  judgeChunkChars: number
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

export function truncateToTokens(text: string, tokens: number): string {
  const limit = Math.max(0, tokens) * 4
  return text.length <= limit ? text : `${text.slice(0, Math.max(0, limit - 1)).trimEnd()}…`
}

export type ContextReport = {
  tokens: number
  chunksIncluded: number
  chunksDropped: number
  turnsIncluded: number
  memoryIncluded: boolean
}
