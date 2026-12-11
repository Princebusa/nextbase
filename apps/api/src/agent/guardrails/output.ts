import type { EvidenceItem, SourceCitation } from "../../domain.js"

export type DraftQuote = { chunkId: string; quote: string }

export function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim()
}

export function verifyQuotes(
  quotes: DraftQuote[],
  pack: EvidenceItem[],
): { sources: SourceCitation[]; errors: string[] } {
  const byId = new Map(pack.map((item) => [item.chunkId, item]))
  const sources: SourceCitation[] = []
  const errors: string[] = []
  const seen = new Set<string>()

  for (const quote of quotes) {
    const chunk = byId.get(quote.chunkId)
    if (!chunk) {
      errors.push(`Unknown chunk ${quote.chunkId}.`)
      continue
    }
    const text = quote.quote.trim()
    if (text.length < 12 || text.length > 800) {
      errors.push(`Quote from ${quote.chunkId} must be 12 to 800 characters.`)
      continue
    }
    if (!normalizeWhitespace(chunk.content).includes(normalizeWhitespace(text))) {
      errors.push(`Quote is not in chunk ${quote.chunkId}.`)
      continue
    }
    const key = `${quote.chunkId}:${normalizeWhitespace(text)}`
    if (seen.has(key)) continue
    seen.add(key)
    sources.push({
      chunkId: chunk.chunkId,
      title: chunk.title,
      section: chunk.section,
      url: chunk.url,
      quote: text,
    })
  }

  return { sources, errors }
}
