import { expandSection, searchChunks } from "./db/qdrant.js"
import { embedText } from "./embed/minilm.js"
import type { HarnessDeps } from "./agent/harness/deps.js"
import { createModelAdapter } from "./llm/adapter.js"

const adapter = createModelAdapter()

export const harnessDeps: HarnessDeps = {
  now: () => Date.now(),
  embed: (text) => embedText(text),
  search: (vector, topK) => searchChunks(vector, topK),
  expand: (documentId, ordinal) => expandSection(documentId, ordinal),
  completeJson: (args) => adapter.completeJson(args),
}
