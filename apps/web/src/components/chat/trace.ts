import type { TraceStep } from "../../lib/api"

function passageCount(step: TraceStep): string {
  const kept = step.detail?.kept
  if (typeof kept === "number") return `Searched the docs (${kept} ${kept === 1 ? "passage" : "passages"})`
  return "Searched the docs"
}

function describeStep(step: TraceStep): string {
  switch (step.step) {
    case "intake":
      return "Checked the request"
    case "policy":
      if (step.outcome === "escalate") return "Stopped before search. This needs a person"
      if (step.outcome === "refuse") return "Stopped before search"
      if (step.outcome === "redacted") return "Removed a key or token from your message"
      return "Allowed the question"
    case "route":
      if (step.outcome.startsWith("conversation")) return "Answered from this conversation, no docs search needed"
      if (step.outcome === "out_of_scope") return "Recognised a request that is not about Ampere"
      if (step.outcome === "docs_question") return ""
      return "Recognised small talk, no docs search needed"
    case "memory":
      return step.outcome === "used_channel" ? `Remembered you use ${String(step.detail?.channel ?? "that channel")}` : ""
    case "rewrite":
      if (step.outcome === "rewritten") return "Used earlier messages for the search"
      if (step.outcome === "skipped") return "Searched with your words"
      return "Used your question as the search"
    case "retrieve":
      if (step.outcome === "below_floor") return "Searched the docs and kept nothing close enough"
      return passageCount(step)
    case "expand_section":
      return "Read the surrounding section"
    case "judge":
      return "Checked whether the docs cover the question"
    case "draft":
      return step.outcome === "repair" ? "Rewrote the answer so the quote would match" : "Wrote the answer from those passages"
    case "verify":
      if (step.outcome === "bound") return "Verified the quote, figures, and links"
      return "Rejected the draft and checked it again"
    default:
      return ""
  }
}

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

export function describeTrace(steps: TraceStep[]): string {
  return steps.map(describeStep).filter(Boolean).join(" → ")
}
