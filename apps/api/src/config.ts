import dotenv from "dotenv"
import { existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

function findRepoRoot(start: string): string {
  let dir = start
  for (let i = 0; i < 6; i++) {
    if (existsSync(resolve(dir, "turbo.json"))) return dir
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return start
}

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = findRepoRoot(here)

for (const path of [resolve(repoRoot, ".env"), resolve(repoRoot, "apps/api/.env")]) {
  if (existsSync(path)) dotenv.config({ path })
}

function integer(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === "") return fallback
  const value = Number(raw)
  if (!Number.isFinite(value)) throw new Error(`${name} must be a number`)
  return value
}

function decimal(name: string, fallback: number): number {
  return integer(name, fallback)
}

function text(name: string, fallback = ""): string {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === "") return fallback
  return raw.trim()
}

export const config = {
  nodeEnv: text("NODE_ENV", "development"),
  port: integer("PORT", 4000),
  webOrigin: text("WEB_ORIGIN", "http://localhost:3000"),
  databaseUrl: text("DATABASE_URL"),
  groqApiKey: text("GROQ_API_KEY"),
  groqBaseUrl: text("GROQ_BASE_URL", "https://api.groq.com/openai/v1"),
  chatModel: text("CHAT_MODEL", "openai/gpt-oss-20b"),
  // Each Groq model has its own free-tier token budget. A 429 moves the call to the next one.
  chatFallbackModels: text("CHAT_FALLBACK_MODELS", "openai/gpt-oss-120b,qwen/qwen3.8-27b")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean),
  embeddingModel: text("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2"),
  embeddingDimensions: integer("EMBEDDING_DIMENSIONS", 384),
  qdrantUrl: text("QDRANT_URL", "http://localhost:6333").replace(/^["']|["']$/g, ""),
  qdrantApiKey: text("QDRANT_API_KEY"),
  qdrantCollection: text("QDRANT_COLLECTION", "ampere_docs"),
  harness: {
    maxSteps: integer("HARNESS_MAX_STEPS", 12),
    maxRetrievals: integer("HARNESS_MAX_RETRIEVALS", 2),
    maxSectionExpansions: integer("HARNESS_MAX_SECTION_EXPANSIONS", 1),
    maxModelCalls: integer("HARNESS_MAX_MODEL_CALLS", 4),
    maxRepairs: integer("HARNESS_MAX_REPAIRS", 1),
    turnTimeoutMs: integer("HARNESS_TURN_TIMEOUT_MS", 20000),
  },
  // Token budget for the prompt of each model call (estimated at 4 characters per token).
  // Evidence has priority: history is dropped first, then memory, then the lowest-ranked chunks.
  context: {
    maxInputTokens: integer("CONTEXT_MAX_INPUT_TOKENS", 3200),
    memoryTokens: integer("CONTEXT_MEMORY_TOKENS", 250),
    historyTokens: integer("CONTEXT_HISTORY_TOKENS", 500),
    minEvidenceTokens: integer("CONTEXT_MIN_EVIDENCE_TOKENS", 900),
    judgeChunkChars: integer("CONTEXT_JUDGE_CHUNK_CHARS", 700),
  },
  retrieval: {
    topK: integer("RETRIEVAL_TOP_K", 6),
    lowScore: decimal("RETRIEVAL_LOW_SCORE", 0.3),
    highScore: decimal("RETRIEVAL_HIGH_SCORE", 0.72),
  },
  chunk: {
    size: integer("CHUNK_SIZE", 600),
    overlap: integer("CHUNK_OVERLAP", 80),
  },
  docs: {
    fullUrl: text("DOCS_FULL_URL", "https://docs.ampere.sh/llms-full.txt"),
    siteOrigin: text("DOCS_ORIGIN", "https://docs.ampere.sh"),
  },
  ingestToken: text("INGEST_TOKEN"),
  rateLimitPerMinute: integer("RATE_LIMIT_PER_MINUTE", 60),
  historyMaxMessages: integer("HISTORY_MAX_MESSAGES", 8),
}

export const repoRootPath = repoRoot
