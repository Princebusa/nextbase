import type { TraceStep } from "../../lib/api"
import { describeTrace } from "./trace"

export function RunTrace({ steps }: { steps: TraceStep[] }) {
  const text = describeTrace(steps)
  if (!text) return null
  return (
    <p className="trace">
      <span className="trace-name">What I used. </span>
      {text}
    </p>
  )
}
