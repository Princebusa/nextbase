import { config } from "../config.js"
import { deleteStaleChunks, listDocumentIds, upsertChunks } from "../db/qdrant.js"
import { embedTexts } from "../embed/minilm.js"
import { DependencyError } from "../llm/errors.js"
import { chunkIdFromHash, chunkPage, hashContent } from "./chunk.js"
import { documentIdFromPath, sourceUrlFor, splitPages } from "./parse.js"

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
    const sourceUrl = sourceUrlFor(config.docs.siteOrigin, page.path)
    const pieces = chunkPage(page, targetChars, overlapChars).map((piece, ordinal) => {
      const contentHash = hashContent(documentId, piece.section, piece.content, piece.toc)
      return {
        ...piece,
        ordinal,
        contentHash,
        id: chunkIdFromHash(contentHash),
        sourceUrl: piece.anchor ? `${sourceUrl}#${piece.anchor}` : sourceUrl,
      }
    })
    const vectors = await embedInBatches(pieces.map((piece) => piece.embedText))
    if (vectors.length !== pieces.length) {
      throw new DependencyError("The embedding response was incomplete.")
    }
    await upsertChunks(
      pieces.map((piece, index) => {
        const embedding = vectors[index]
        if (!embedding) throw new DependencyError("The embedding response was incomplete.")
        embedded += 1
        return {
          id: piece.id,
          documentId,
          title: page.title,
          section: piece.section,
          anchor: piece.anchor,
          content: piece.content,
          sourceUrl: piece.sourceUrl,
          contentHash: piece.contentHash,
          ordinal: piece.ordinal,
          toc: piece.toc,
          embedding,
        }
      }),
    )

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
  const size = 8
  for (let index = 0; index < texts.length; index += size) {
    vectors.push(...(await embedTexts(texts.slice(index, index + size))))
  }
  return vectors
}
