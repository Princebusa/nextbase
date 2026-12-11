export type AnswerStatus =
  | "answered"
  | "partial"
  | "refused"
  | "escalated"
  | "clarification_needed"

export type TraceStep = {
  step: "intake" | "policy" | "rewrite" | "retrieve" | "expand_section" | "judge" | "draft" | "verify"
  outcome: string
  detail?: Record<string, string | number | boolean | null>
}

export type SourceCitation = {
  chunkId: string
  title: string
  section: string
  url: string
  quote: string
}

export type NextAction = {
  type: "none" | "clarify" | "human_support" | "documentation"
  message: string | null
}

export type ChatResponse = {
  conversationId: string
  messageId: string
  answer: {
    text: string
    status: AnswerStatus
    label: string
  }
  sources: SourceCitation[]
  nextAction: NextAction
  run: {
    id: string
    terminal: AnswerStatus
    stopReason: string
    steps: TraceStep[]
  }
  meta: {
    model: string
    modelCalls: number
    processingTimeMs: number
  }
}

let originPromise: Promise<string> | null = null

function apiOrigin(): Promise<string> {
  originPromise ??= fetch("/api-public-config")
    .then(async (response) => {
      if (!response.ok) return "http://localhost:4000"
      const body = (await response.json()) as { apiUrl?: string }
      return (body.apiUrl || "http://localhost:4000").replace(/\/$/, "")
    })
    .catch(() => "http://localhost:4000")
  return originPromise
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: string } }
    if (body.error?.message) return body.error.message
  } catch {
    // The body was not the error JSON.
  }
  if (response.status === 429) return "Too many messages. Wait a minute and try again."
  return "The request could not be completed."
}

export async function postChat(input: {
  conversationId: string | null
  message: string
}): Promise<ChatResponse> {
  let response: Response
  try {
    const origin = await apiOrigin()
    response = await fetch(`${origin}/api/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: input.conversationId ?? undefined,
        message: input.message,
      }),
    })
  } catch {
    throw new Error("The API is not reachable. Start it on port 4000 and try again.")
  }
  if (!response.ok) throw new Error(await readError(response))
  return (await response.json()) as ChatResponse
}
