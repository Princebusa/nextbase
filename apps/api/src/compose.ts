import { expandSection, searchChunks } from "./db/chunks.js"
import type { HarnessDeps } from "./harness/deps.js"
import { createModelAdapter } from "./llm/adapter.js"

const adapter = createModelAdapter()

export const harnessDeps: HarnessDeps = {
  now: () => Date.now(),
  embed: (text) => adapter.embed(text),
  search: (vector, topK) => searchChunks(vector, topK),
  expand: (documentId, ordinal) => expandSection(documentId, ordinal),
  completeJson: (args) => adapter.completeJson(args),
}
