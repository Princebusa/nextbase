export type HistoryMessage = {
  role: "user" | "assistant"
  content: string
}

export type EvidenceItem = {
  chunkId: string
  documentId: string
  title: string
  section: string
  url: string
  content: string
  score: number
  ordinal: number
  toc?: string[]
}

export type AnswerStatus =
  | "answered"
  | "partial"
  | "refused"
  | "escalated"
  | "clarification_needed"
  | "conversation"

export type AnswerLabel =
  | "Supported"
  | "Partially supported"
  | "Not documented"
  | "Needs a person"
  | "Need a detail"
  | "From this chat"

export type NextActionType = "none" | "clarify" | "human_support" | "documentation"

export type SourceCitation = {
  chunkId: string
  title: string
  section: string
  url: string
  quote: string
}

export type SupportContact = {
  label: string
  email: string
  href: string
}

export type NextAction = {
  type: NextActionType
  message: string | null
  // Present when a person has to take over: where to reach them.
  contact?: SupportContact
}

export type TraceStepName =
  | "intake"
  | "policy"
  | "route"
  | "memory"
  | "rewrite"
  | "retrieve"
  | "expand_section"
  | "judge"
  | "draft"
  | "verify"

export type TraceDetail = Record<string, string | number | boolean | null>

export type TraceEvent = {
  step: TraceStepName
  outcome: string
  detail?: TraceDetail
}

export type StopReason =
  | "verified"
  | "verified_partial"
  | "policy_refused"
  | "no_evidence"
  | "unverified_draft"
  | "policy_escalated"
  | "needs_clarification"
  | "conflict_disclosed"
  | "timeout"
  | "invalid_output"
  | "dependency_down"
  | "conversation_answer"
  | "out_of_scope"
