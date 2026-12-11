import { createHash } from "node:crypto"
import { stripComponents, type DocPage } from "./parse.js"

export type TextChunk = {
  section: string
  content: string
}

function splitSections(markdown: string): { heading: string; body: string }[] {
  const matches = [...markdown.matchAll(/^##\s+(.+)$/gm)]
  if (matches.length === 0) {
    const body = markdown.trim()
    return body ? [{ heading: "Overview", body }] : []
  }

  return matches.flatMap((match, index) => {
    const rawHeading = match[1]?.replace(/\s*\[#[^\]]+\]\s*$/, "").trim()
    if (!rawHeading || match.index === undefined) return []
    const start = match.index + match[0].length
    const next = matches[index + 1]
    const end = next?.index ?? markdown.length
    const body = markdown.slice(start, end).trim()
    if (!body) return []
    return [{ heading: rawHeading, body }]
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
  const sections = splitSections(stripComponents(page.markdown))
  const chunks: TextChunk[] = []
  for (const section of sections) {
    const header = `# ${page.title}\n## ${section.heading}\n\n`
    const pieces = splitLong(section.body, Math.max(targetChars - header.length, 400), overlapChars)
    for (const piece of pieces) {
      chunks.push({ section: section.heading, content: `${header}${piece}`.trim() })
    }
  }
  return chunks
}

export function hashContent(documentId: string, section: string, content: string): string {
  return createHash("sha256").update(`${documentId}\n${section}\n${content}`).digest("hex")
}

export function chunkIdFromHash(hash: string): string {
  return `chk_${hash.slice(0, 24)}`
}
