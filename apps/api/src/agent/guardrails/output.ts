// Output guardrails. A drafted answer is only shown after every check here passes.
//   1. every quote is verbatim from a retrieved passage (these become the citations)
//   2. every price, percentage, and large number in the text appears in a cited passage
//   3. every link is either in a cited passage or on the docs host
//   4. the text never claims to have done something on the user's account
// Formatting is cleaned deterministically, because it is not a fact.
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

// Strip what the UI must never show: chunk ids, markdown, stray whitespace.
export function sanitizeAnswer(text: string): string {
  return text
    .replace(/\s*\(?\bchk_[A-Za-z0-9_-]+\)?/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

const NUMBER_PATTERNS = [/\$\s?\d[\d,]*(?:\.\d+)?/g, /\d+(?:\.\d+)?\s?%/g, /\b\d{1,3}(?:,\d{3})+\b/g, /\b\d{4,}\b/g]

function digitsOnly(value: string): string {
  return value.replace(/[^\d.]/g, "")
}

function numberTokens(text: string): string[] {
  const found = new Set<string>()
  for (const pattern of NUMBER_PATTERNS) {
    for (const match of text.matchAll(pattern)) found.add(match[0].trim())
  }
  return [...found]
}

// A figure is grounded when it appears in the cited passages, or the user typed it in their own question.
export function findUngroundedFigures(text: string, cited: EvidenceItem[], question = ""): string[] {
  const evidence = cited.map((item) => item.content).join("\n")
  const evidenceNumbers = new Set(numberTokens(evidence).map(digitsOnly))
  const questionNumbers = new Set(numberTokens(question).map(digitsOnly))
  const bareEvidence = evidence.replace(/,/g, "")

  return numberTokens(text).filter((token) => {
    const digits = digitsOnly(token)
    if (evidenceNumbers.has(digits) || questionNumbers.has(digits)) return false
    return !bareEvidence.includes(digits)
  })
}

export function findForeignLinks(text: string, cited: EvidenceItem[], allowedHosts: string[]): string[] {
  const evidence = cited.map((item) => `${item.content}\n${item.url}`).join("\n")
  const links = text.match(/https?:\/\/[^\s)"']+/g) ?? []
  return links.filter((link) => {
    const clean = link.replace(/[.,;:!?]+$/, "")
    if (evidence.includes(clean)) return false
    try {
      return !allowedHosts.includes(new URL(clean).host)
    } catch {
      return true
    }
  })
}

const ACCOUNT_CLAIM =
  /\bI(?:'ve| have)?\s+(?:checked|looked up|updated|changed|cancell?ed|refunded|reset|deleted|upgraded|downgraded|restarted)\s+(?:your|the)\s+(?:account|plan|subscription|balance|wallet|assistant|bot|server|credits?)\b/i

export function claimsAccountAction(text: string): boolean {
  return ACCOUNT_CLAIM.test(text)
}

export type AnswerCheck = {
  sources: SourceCitation[]
  text: string
  errors: string[]
  // Quotes that were not verbatim. They never become citations, so one slip does not sink a good answer.
  droppedQuotes: number
}

export function checkAnswer(input: {
  text: string
  quotes: DraftQuote[]
  pack: EvidenceItem[]
  question: string
  allowedHosts: string[]
}): AnswerCheck {
  const verified = verifyQuotes(input.quotes, input.pack)
  const text = sanitizeAnswer(input.text)
  const droppedQuotes = verified.errors.length

  if (verified.sources.length === 0) {
    return { sources: [], text, errors: [...verified.errors, "The answer has no verified quote."], droppedQuotes }
  }

  const errors: string[] = []

  const citedIds = new Set(verified.sources.map((source) => source.chunkId))
  const cited = input.pack.filter((item) => citedIds.has(item.chunkId))

  const figures = findUngroundedFigures(text, cited, input.question)
  if (figures.length > 0) {
    errors.push(`These figures are not in the cited passages: ${figures.join(", ")}. Remove them or quote the passage that has them.`)
  }

  const links = findForeignLinks(text, cited, input.allowedHosts)
  if (links.length > 0) {
    errors.push(`These links are not in the cited passages: ${links.join(", ")}. Remove them.`)
  }

  if (claimsAccountAction(text)) {
    errors.push("The answer claims an action on the user's account. You cannot act on accounts. Remove it.")
  }

  return { sources: verified.sources, text, errors, droppedQuotes }
}
