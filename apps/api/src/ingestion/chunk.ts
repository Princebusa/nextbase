import { createHash } from "node:crypto"
import { stripComponents, type DocPage } from "./parse.js"

export type TextChunk = {
  section: string
  anchor: string
  content: string
  embedText: string
  toc: string[]
}

type TocEntry = {
  heading: string
  anchor: string
}

function parseHeading(raw: string): TocEntry | null {
  const withAnchor = raw.match(/^(.*?)\s*\[#([^\]]+)\]\s*$/)
  const heading = (withAnchor?.[1] ?? raw).trim()
  const anchor = (withAnchor?.[2] ?? slugHeading(heading)).trim()
  if (!heading || !anchor) return null
  return { heading, anchor }
}

function slugHeading(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export function tableOfContents(markdown: string): TocEntry[] {
  const entries: TocEntry[] = []
  for (const match of stripComponents(markdown).matchAll(/^##\s+(.+)$/gm)) {
    const entry = parseHeading(match[1] ?? "")
    if (entry) entries.push(entry)
  }
  return entries
}

function splitSections(markdown: string): { heading: string; anchor: string; body: string }[] {
  const matches = [...markdown.matchAll(/^##\s+(.+)$/gm)]
  if (matches.length === 0) {
    const body = markdown.trim()
    return body ? [{ heading: "Overview", anchor: "overview", body }] : []
  }

  return matches.flatMap((match, index) => {
    const entry = parseHeading(match[1] ?? "")
    if (!entry || match.index === undefined) return []
    const start = match.index + match[0].length
    const next = matches[index + 1]
    const end = next?.index ?? markdown.length
    const body = markdown.slice(start, end).trim()
    if (!body) return []
    return [{ heading: entry.heading, anchor: entry.anchor, body }]
  })
}

function splitLong(body: string, target: number, overlap: number): string[] {
  const trimmed = body.trim()
  if (!trimmed) return []
  if (trimmed.length <= target) return [trimmed]

  const paragraphs = trimmed.split(/\n{2,}/)
  const chunks: string[] = []
  let current = ""

  const pushCurrent = () => {
    if (current.trim()) chunks.push(current.trim())
    current = ""
  }

  for (const paragraph of paragraphs) {
    const piece = paragraph.trim()
    if (!piece) continue
    if (piece.length > target) {
      pushCurrent()
      const step = Math.max(target - overlap, 200)
      for (let index = 0; index < piece.length; index += step) {
        chunks.push(piece.slice(index, index + target).trim())
      }
      continue
    }
    const next = current ? `${current}\n\n${piece}` : piece
    if (next.length > target && current) {
      const tail = current.slice(-overlap)
      chunks.push(current.trim())
      current = `${tail}\n\n${piece}`.trim()
    } else {
      current = next
    }
  }
  pushCurrent()
  return chunks.filter(Boolean)
}

export function chunkPage(page: DocPage, targetChars: number, overlapChars: number): TextChunk[] {
  const markdown = stripComponents(page.markdown)
  const toc = tableOfContents(markdown)
  const outline =
    toc.length > 0 ? `Table of contents:\n${toc.map((entry) => `- ${entry.heading}`).join("\n")}\n\n` : ""
  const sections = splitSections(markdown)
  const chunks: TextChunk[] = []
  for (const section of sections) {
    const header = `# ${page.title}\n## ${section.heading}\n\n`
    const pieces = splitLong(section.body, Math.max(targetChars - header.length, 400), overlapChars)
    for (const piece of pieces) {
      const content = `${header}${piece}`.trim()
      const embedText = `# ${page.title}\n${outline}## ${section.heading}\n\n${piece}`.trim()
      chunks.push({
        section: section.heading,
        anchor: section.anchor,
        content,
        embedText,
        toc: toc.map((entry) => entry.heading),
      })
    }
  }
  return chunks
}

export function hashContent(documentId: string, section: string, content: string, toc: string[]): string {
  return createHash("sha256").update(`${documentId}\n${section}\n${toc.join("\n")}\n${content}`).digest("hex")
}

export function chunkIdFromHash(hash: string): string {
  return `chk_${hash.slice(0, 24)}`
}
