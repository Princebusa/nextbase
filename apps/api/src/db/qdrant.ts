import { QdrantClient } from "@qdrant/js-client-rest"
import { config } from "../config.js"
import type { EvidenceItem } from "../domain.js"
import { DependencyError } from "../llm/errors.js"

const client = new QdrantClient({
  url: config.qdrantUrl,
  apiKey: config.qdrantApiKey || undefined,
  checkCompatibility: false,
})

type StoredChunk = {
  id: string
  documentId: string
  title: string
  section: string
  anchor: string
  content: string
  sourceUrl: string
  contentHash: string
  ordinal: number
  toc: string[]
  embedding: number[]
}

function pointId(hash: string): string {
  const chars = hash.slice(0, 32).padEnd(32, "0").split("")
  chars[12] = "4"
  const variant = Number.parseInt(chars[16] ?? "8", 16)
  chars[16] = ((variant & 0x3) | 0x8).toString(16)
  const hex = chars.join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function asStoreError(error: unknown): DependencyError {
  if (error instanceof DependencyError) return error
  return new DependencyError("The vector store is unavailable.")
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null
}

function headings(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === "string" && item.length > 0)
}

function asEvidence(payload: Record<string, unknown> | null | undefined, score: number): EvidenceItem | null {
  if (!payload) return null
  const chunkId = text(payload.chunkId)
  const documentId = text(payload.documentId)
  const title = text(payload.title)
  const url = text(payload.url)
  const content = text(payload.content)
  if (!chunkId || !documentId || !title || !url || !content) return null
  const ordinal = typeof payload.ordinal === "number" ? payload.ordinal : Number(payload.ordinal)
  return {
    chunkId,
    documentId,
    title,
    section: typeof payload.section === "string" ? payload.section : "",
    url,
    content,
    score,
    ordinal: Number.isFinite(ordinal) ? ordinal : 0,
    toc: headings(payload.toc),
  }
}

async function vectorSize(): Promise<number | null> {
  const info = await client.getCollection(config.qdrantCollection)
  const vectors = info.config.params.vectors
  if (!vectors || typeof vectors !== "object") return null
  if ("size" in vectors && typeof vectors.size === "number") return vectors.size
  return null
}

export async function ensureCollection(): Promise<void> {
  try {
    const existing = await client.collectionExists(config.qdrantCollection)
    const exists = typeof existing === "boolean" ? existing : existing.exists
    if (!exists) {
      await client.createCollection(config.qdrantCollection, {
        vectors: { size: config.embeddingDimensions, distance: "Cosine" },
      })
      await client.createPayloadIndex(config.qdrantCollection, {
        field_name: "documentId",
        field_schema: "keyword",
      })
      await client.createPayloadIndex(config.qdrantCollection, {
        field_name: "contentHash",
        field_schema: "keyword",
      })
      await client.createPayloadIndex(config.qdrantCollection, {
        field_name: "ordinal",
        field_schema: "integer",
      })
      return
    }
    const size = await vectorSize()
    if (size !== config.embeddingDimensions) {
      throw new DependencyError(
        `Qdrant collection ${config.qdrantCollection} is ${size ?? "unknown"} dimensions. Expected ${config.embeddingDimensions}.`,
      )
    }
  } catch (error) {
    throw asStoreError(error)
  }
}

export async function pingQdrant(): Promise<void> {
  try {
    await client.getCollections()
  } catch (error) {
    throw asStoreError(error)
  }
}

export async function upsertChunks(chunks: StoredChunk[]): Promise<void> {
  if (chunks.length === 0) return
  try {
    await ensureCollection()
    const size = 64
    for (let index = 0; index < chunks.length; index += size) {
      const batch = chunks.slice(index, index + size)
      await client.upsert(config.qdrantCollection, {
        wait: true,
        points: batch.map((chunk) => ({
          id: pointId(chunk.contentHash),
          vector: chunk.embedding,
          payload: {
            chunkId: chunk.id,
            documentId: chunk.documentId,
            title: chunk.title,
            section: chunk.section,
            anchor: chunk.anchor,
            content: chunk.content,
            url: chunk.sourceUrl,
            contentHash: chunk.contentHash,
            ordinal: chunk.ordinal,
            toc: chunk.toc,
          },
        })),
      })
    }
  } catch (error) {
    throw asStoreError(error)
  }
}

export async function deleteStaleChunks(documentId: string, keepHashes: string[]): Promise<void> {
  try {
    await ensureCollection()
    await client.delete(config.qdrantCollection, {
      wait: true,
      filter:
        keepHashes.length === 0
          ? { must: [{ key: "documentId", match: { value: documentId } }] }
          : {
              must: [{ key: "documentId", match: { value: documentId } }],
              must_not: [{ key: "contentHash", match: { any: keepHashes } }],
            },
    })
  } catch (error) {
    throw asStoreError(error)
  }
}

export async function listDocumentIds(): Promise<string[]> {
  try {
    await ensureCollection()
    const ids = new Set<string>()
    let offset: string | number | Record<string, unknown> | null | undefined
    for (;;) {
      const page = await client.scroll(config.qdrantCollection, {
        limit: 128,
        offset,
        with_payload: ["documentId"],
        with_vector: false,
      })
      for (const point of page.points) {
        const documentId = text(point.payload?.documentId)
        if (documentId) ids.add(documentId)
      }
      if (page.next_page_offset == null) break
      offset = page.next_page_offset
    }
    return [...ids]
  } catch (error) {
    throw asStoreError(error)
  }
}

export async function searchChunks(vector: number[], topK: number): Promise<EvidenceItem[]> {
  try {
    await ensureCollection()
    const hits = await client.query(config.qdrantCollection, {
      query: vector,
      limit: topK,
      with_payload: true,
    })
    return hits.points.flatMap((hit) => {
      const item = asEvidence(hit.payload ?? null, hit.score)
      return item ? [item] : []
    })
  } catch (error) {
    throw asStoreError(error)
  }
}

export async function expandSection(documentId: string, ordinal: number): Promise<EvidenceItem[]> {
  try {
    await ensureCollection()
    const page = await client.scroll(config.qdrantCollection, {
      filter: {
        must: [
          { key: "documentId", match: { value: documentId } },
          { key: "ordinal", range: { gte: ordinal - 1, lte: ordinal + 1 } },
        ],
      },
      limit: 8,
      with_payload: true,
      with_vector: false,
    })
    return page.points
      .flatMap((point) => {
        const item = asEvidence(point.payload, 0)
        return item ? [item] : []
      })
      .sort((left, right) => left.ordinal - right.ordinal)
  } catch (error) {
    throw asStoreError(error)
  }
}
