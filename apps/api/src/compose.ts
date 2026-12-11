import { createAgent } from "./agent/index.js"
import type { HarnessDeps } from "./agent/harness/deps.js"
import { expandSection, searchChunks } from "./db/qdrant.js"
import { postgresMemoryStore } from "./db/memory-store.js"
import { embedText } from "./embed/minilm.js"
import { createModelAdapter } from "./llm/adapter.js"

const adapter = createModelAdapter()

const harnessDeps: HarnessDeps = {
  now: () => Date.now(),
  embed: (text) => embedText(text),
  search: (vector, topK) => searchChunks(vector, topK),
  expand: (documentId, ordinal) => expandSection(documentId, ordinal),
  completeJson: (args) => adapter.completeJson(args),
}

// The composition root: the only place that knows which adapters back the agent's ports.
export const agent = createAgent({ harness: harnessDeps, memory: postgresMemoryStore })
