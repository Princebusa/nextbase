import type { TraceStep } from "../../lib/api"

// What the harness is doing now, given the last step it reported.
export function liveLabel(steps: TraceStep[]): string {
  const last = steps.at(-1)
  if (!last) return "Reading your question"
  switch (last.step) {
    case "intake":
    case "policy":
    case "rewrite":
      return "Searching the docs"
    case "retrieve":
    case "expand_section":
      return "Checking whether the docs cover the question"
    case "judge":
      return "Writing the answer from those passages"
    case "draft":
      return "Checking the answer against the quote"
    default:
      return "Finishing the answer"
  }
}
