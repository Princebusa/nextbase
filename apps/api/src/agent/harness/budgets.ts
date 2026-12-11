import { ModelTimeoutError } from "../../llm/errors.js"

export type HarnessLimits = {
  maxSteps: number
  maxRetrievals: number
  maxSectionExpansions: number
  maxModelCalls: number
  maxRepairs: number
  turnTimeoutMs: number
}

// One budget per turn. Code, not the model, decides when a turn has spent too much.
export type Budget = {
  readonly modelCalls: number
  canCallModel(): boolean
  spendModelCall(): void
  canRetrieve(): boolean
  spendRetrieval(): void
  canExpand(): boolean
  spendExpansion(): void
  ensureTime(): void
  remainingMs(): number
}

export function createBudget(limits: HarnessLimits, now: () => number, stepCount: () => number): Budget {
  const started = now()
  let modelCalls = 0
  let retrievals = 0
  let expansions = 0

  return {
    get modelCalls() {
      return modelCalls
    },
    canCallModel: () => modelCalls < limits.maxModelCalls,
    spendModelCall() {
      modelCalls += 1
    },
    canRetrieve: () => retrievals < limits.maxRetrievals,
    spendRetrieval() {
      retrievals += 1
    },
    canExpand: () => expansions < limits.maxSectionExpansions,
    spendExpansion() {
      expansions += 1
    },
    ensureTime() {
      if (now() - started > limits.turnTimeoutMs || stepCount() > limits.maxSteps) throw new ModelTimeoutError()
    },
    remainingMs: () => Math.max(1, limits.turnTimeoutMs - (now() - started)),
  }
}
