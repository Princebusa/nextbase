import { config } from "../../config.js"
import type { EvidenceItem } from "../../domain.js"
import { roundScore } from "../harness/result.js"
import type { Turn } from "../harness/turn.js"

// Tool: search the documentation. The only way the agent reads product facts.
// Returns passages above the score floor; an exhausted retrieval budget returns nothing.
export async function searchDocs(turn: Turn, query: string): Promise<EvidenceItem[]> {
  turn.budget.ensureTime()
  if (!turn.budget.canRetrieve()) return []
  turn.budget.spendRetrieval()

  const vector = await turn.deps.embed(query.slice(0, 2000))
  const hits = await turn.deps.search(vector, config.retrieval.topK)
  const kept = hits.filter((hit) => hit.score >= config.retrieval.lowScore)

  turn.trace.push({
    step: "retrieve",
    outcome: kept.length > 0 ? "kept" : "below_floor",
    detail: { kept: kept.length, topScore: roundScore(hits[0]?.score ?? 0) },
  })
  return kept
}
