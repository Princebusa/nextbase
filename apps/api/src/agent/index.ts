import type { HistoryMessage, TraceEvent } from "../domain.js"
import type { HarnessDeps } from "./harness/deps.js"
import { runHarness, type HarnessResult } from "./harness/runner.js"
import { emptyMemory, recordTurn } from "./memory/memory.js"
import type { ConversationMemory, MemoryStore } from "./memory/types.js"

export type AgentInput = {
  conversationId: string
  message: string
  history: HistoryMessage[]
  redactions?: number
  onStep?: (event: TraceEvent) => void
}

export type Agent = {
  respond(input: AgentInput): Promise<HarnessResult>
}

export type AgentDeps = {
  harness: HarnessDeps
  memory: MemoryStore
}

// The one entry point the transport layer calls. Order of work for each turn:
//   load memory -> run the harness -> record the turn -> save memory.
// Memory is best effort. A store failure is logged and the turn still completes.
export function createAgent(deps: AgentDeps): Agent {
  return {
    async respond(input) {
      let memory: ConversationMemory = emptyMemory()
      try {
        memory = await deps.memory.load(input.conversationId)
      } catch (error) {
        console.error(JSON.stringify({ msg: "memory_load_failed", name: error instanceof Error ? error.name : "unknown" }))
      }

      const result = await runHarness(
        { message: input.message, history: input.history, memory, redactions: input.redactions },
        deps.harness,
        input.onStep,
      )

      if (result.ok && result.answer) {
        try {
          const next = recordTurn(memory, {
            question: input.message,
            status: result.answer.status,
            sources: result.sources,
          })
          await deps.memory.save(input.conversationId, next)
        } catch (error) {
          console.error(JSON.stringify({ msg: "memory_save_failed", name: error instanceof Error ? error.name : "unknown" }))
        }
      }

      return result
    },
  }
}
