import { Prisma } from "@prisma/client"
import type { EvidenceItem } from "../domain.js"
import { prisma } from "./client.js"

type ChunkRow = {
  chunkId: string
  documentId: string
  title: string
  section: string
  url: string
  content: string
  ordinal: number
  score: number | string
}

export function toVectorLiteral(values: number[]): string {
  if (values.length === 0) throw new Error("empty embedding")
  const parts = values.map((value) => {
    if (!Number.isFinite(value)) throw new Error("non-finite embedding")
    return String(value)
  })
  return `[${parts.join(",")}]`
}

function asEvidence(row: ChunkRow, score: number): EvidenceItem {
  return {
    chunkId: row.chunkId,
    documentId: row.documentId,
    title: row.title,
    section: row.section,
    url: row.url,
    content: row.content,
    ordinal: row.ordinal,
    score,
  }
}

export async function listContentHashes(documentId: string): Promise<Set<string>> {
  const rows = await prisma.$queryRaw<{ contentHash: string }[]>`
    SELECT content_hash AS "contentHash"
    FROM chunks
    WHERE document_id = ${documentId}
  `
  return new Set(rows.map((row) => row.contentHash))
}

export async function upsertChunk(input: {
  id: string
  documentId: string
  title: string
  section: string
  content: string
  sourceUrl: string
  contentHash: string
  ordinal: number
  embedding: number[] | null
}): Promise<void> {
  if (input.embedding) {
    const literal = toVectorLiteral(input.embedding)
    await prisma.$executeRaw`
      INSERT INTO chunks (
        id, document_id, title, section, content, source_url, content_hash, ordinal, embedding, updated_at
      ) VALUES (
        ${input.id},
        ${input.documentId},
        ${input.title},
        ${input.section},
        ${input.content},
        ${input.sourceUrl},
        ${input.contentHash},
        ${input.ordinal},
        ${literal}::vector,
        CURRENT_TIMESTAMP
      )
      ON CONFLICT (content_hash) DO UPDATE SET
        title = EXCLUDED.title,
        section = EXCLUDED.section,
        content = EXCLUDED.content,
        source_url = EXCLUDED.source_url,
        document_id = EXCLUDED.document_id,
        ordinal = EXCLUDED.ordinal,
        embedding = EXCLUDED.embedding,
        updated_at = CURRENT_TIMESTAMP
    `
    return
  }

  await prisma.$executeRaw`
    UPDATE chunks
    SET
      title = ${input.title},
      section = ${input.section},
      source_url = ${input.sourceUrl},
      document_id = ${input.documentId},
      ordinal = ${input.ordinal},
      updated_at = CURRENT_TIMESTAMP
    WHERE content_hash = ${input.contentHash}
  `
}

export async function deleteStaleChunks(documentId: string, keepHashes: string[]): Promise<void> {
  if (keepHashes.length === 0) {
    await prisma.$executeRaw`DELETE FROM chunks WHERE document_id = ${documentId}`
    return
  }
  await prisma.$executeRaw`
    DELETE FROM chunks
    WHERE document_id = ${documentId}
      AND content_hash NOT IN (${Prisma.join(keepHashes)})
  `
}

export async function listDocumentIds(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ documentId: string }[]>`
    SELECT DISTINCT document_id AS "documentId" FROM chunks
  `
  return rows.map((row) => row.documentId)
}

export async function searchChunks(vector: number[], topK: number): Promise<EvidenceItem[]> {
  const literal = toVectorLiteral(vector)
  const rows = await prisma.$queryRaw<ChunkRow[]>`
    SELECT
      id AS "chunkId",
      document_id AS "documentId",
      title,
      section,
      content,
      source_url AS "url",
      ordinal,
      1 - (embedding <=> ${literal}::vector) AS score
    FROM chunks
    WHERE embedding IS NOT NULL
    ORDER BY embedding <=> ${literal}::vector
    LIMIT ${topK}
  `
  return rows.map((row) => asEvidence(row, Number(row.score)))
}

export async function expandSection(documentId: string, ordinal: number): Promise<EvidenceItem[]> {
  const rows = await prisma.$queryRaw<ChunkRow[]>`
    SELECT
      id AS "chunkId",
      document_id AS "documentId",
      title,
      section,
      content,
      source_url AS "url",
      ordinal,
      0 AS score
    FROM chunks
    WHERE document_id = ${documentId}
      AND ordinal BETWEEN ${ordinal - 1} AND ${ordinal + 1}
    ORDER BY ordinal ASC
  `
  return rows.map((row) => asEvidence(row, 0))
}
