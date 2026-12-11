import type { EvidenceItem } from "../../domain.js"
import type { Turn } from "../harness/turn.js"

// Tool: read the rest of the best passage's section, so a "how do I" answer has all of its steps.
export async function expandSection(turn: Turn, pack: EvidenceItem[]): Promise<EvidenceItem[]> {
  const best = pack[0]
  if (!best || !turn.budget.canExpand()) return pack

  turn.budget.ensureTime()
  turn.budget.spendExpansion()

  const extra = await turn.deps.expand(best.documentId, best.ordinal)
  const seen = new Set(pack.map((item) => item.chunkId))
  const merged = [...pack]
  let added = 0
  for (const item of extra) {
    if (seen.has(item.chunkId)) continue
    merged.push({ ...item, score: best.score })
    seen.add(item.chunkId)
    added += 1
  }

  turn.trace.push({ step: "expand_section", outcome: added > 0 ? "added" : "none", detail: { added } })
  return merged
}
