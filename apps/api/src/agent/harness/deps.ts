import type { EvidenceItem } from "../../domain.js"

export type CompleteJson = <T>(args: {
  system: string
  user: string
  schema: { parse: (data: unknown) => T }
  timeoutMs: number
}) => Promise<T>

export type HarnessDeps = {
  now: () => number
  embed: (text: string) => Promise<number[]>
  search: (vector: number[], topK: number) => Promise<EvidenceItem[]>
  expand: (documentId: string, ordinal: number) => Promise<EvidenceItem[]>
  completeJson: CompleteJson
}
