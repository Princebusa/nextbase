import type { TraceEvent } from "../../domain.js"

export type Trace = {
  readonly steps: TraceEvent[]
  push(event: TraceEvent): void
}

// Every step is recorded for the final answer and also reported live, so the UI can stream progress.
export function createTrace(onStep?: (event: TraceEvent) => void): Trace {
  const steps: TraceEvent[] = []
  return {
    steps,
    push(event) {
      steps.push(event)
      onStep?.(event)
    },
  }
}
