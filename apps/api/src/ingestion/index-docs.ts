import { config } from "../config.js"
import { deleteStaleChunks, listContentHashes, listDocumentIds, upsertChunk } from "../db/chunks.js"
import { DependencyError } from "../llm/errors.js"
import { createModelAdapter } from "../llm/adapter.js"
import { chunkIdFromHash, chunkPage, hashContent } from "./chunk.js"
import { documentIdFromPath, sourceUrlFor, splitPages } from "./parse.js"

const adapter = createModelAdapter()

export async function ingestDocumentation(): Promise<{
  documents: number
  chunks: number
  embedded: number
}> {
  const response = await fetch(config.docs.fullUrl, {
    signal: AbortSignal.timeout(20_000),
    headers: { "user-agent": "ampere-support-bot/1.0" },
  })
  if (!response.ok) throw new DependencyError(`Could not fetch docs (${response.status}).`)

  const pages = splitPages(await response.text())
  if (pages.length === 0) throw new DependencyError("The docs export did not contain any pages.")

  const targetChars = config.chunk.size * 4
  const overlapChars = config.chunk.overlap * 4
  const seen = new Set<string>()
  let chunks = 0
  let embedded = 0

  for (const page of pages) {
    const documentId = documentIdFromPath(page.path)
    seen.add(documentId)
    const pieces = chunkPage(page, targetChars, overlapChars).map((piece, ordinal) => {
      const contentHash = hashContent(documentId, piece.section, piece.content)
      return {
        ...piece,
        ordinal,
        contentHash,
        id: chunkIdFromHash(contentHash),
        sourceUrl: sourceUrlFor(config.docs.siteOrigin, page.path),
      }
    })
    const existing = await listContentHashes(documentId)
    const missing = pieces.filter((piece) => !existing.has(piece.contentHash))
    const vectors = await embedInBatches(missing.map((piece) => piece.content))
    const vectorByHash = new Map(missing.map((piece, index) => [piece.contentHash, vectors[index]]))

    for (const piece of pieces) {
      const embedding = vectorByHash.get(piece.contentHash) ?? null
      if (embedding) embedded += 1
      await upsertChunk({
        id: piece.id,
        documentId,
        title: page.title,
        section: piece.section,
        content: piece.content,
        sourceUrl: piece.sourceUrl,
        contentHash: piece.contentHash,
        ordinal: piece.ordinal,
        embedding,
      })
    }

    chunks += pieces.length
    await deleteStaleChunks(
      documentId,
      pieces.map((piece) => piece.contentHash),
    )
  }

  for (const documentId of await listDocumentIds()) {
    if (!seen.has(documentId)) await deleteStaleChunks(documentId, [])
  }

  return { documents: pages.length, chunks, embedded }
}

async function embedInBatches(texts: string[]): Promise<number[][]> {
  const vectors: number[][] = []
  const size = 16
  for (let index = 0; index < texts.length; index += size) {
    const batch = texts.slice(index, index + size)
    vectors.push(...(await adapter.embedMany(batch)))
  }
  return vectors
}
