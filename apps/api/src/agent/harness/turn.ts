import type { HistoryMessage } from "../../domain.js"
import type { ConversationMemory } from "../memory/types.js"
import type { Budget } from "./budgets.js"
import type { HarnessDeps } from "./deps.js"
import type { Trace } from "./trace.js"

// Everything one turn needs, passed to every step and tool. Steps never reach for globals.
export type Turn = {
  message: string
  history: HistoryMessage[]
  memory: ConversationMemory
  deps: HarnessDeps
  budget: Budget
  trace: Trace
}
