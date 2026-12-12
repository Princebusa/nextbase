export type AnswerStatus =
  | "answered"
  | "partial"
  | "refused"
  | "escalated"
  | "clarification_needed"
  | "conversation"

export type TraceStep = {
  step:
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

export type SupportContact = {
  label: string
  email: string
  href: string
}

export type NextAction = {
  type: "none" | "clarify" | "human_support" | "documentation"
  message: string | null
  contact?: SupportContact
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

const DEFAULT_API_URL = "http://localhost:4000"

// Vite bakes this in at build time (see vite.config.ts). Dev still serves /api-public-config.
function builtInApiUrl(): string | null {
  const value = import.meta.env.PUBLIC_API_URL
  if (typeof value === "string" && value.trim()) return value.trim().replace(/\/$/, "")
  return null
}

function apiOrigin(): Promise<string> {
  const baked = builtInApiUrl()
  if (baked) {
    originPromise ??= Promise.resolve(baked)
    return originPromise
  }

  originPromise ??= fetch("/api-public-config")
    .then(async (response) => {
      if (!response.ok) return DEFAULT_API_URL
      const body = (await response.json()) as { apiUrl?: string }
      return (body.apiUrl || DEFAULT_API_URL).replace(/\/$/, "")
    })
    .catch(() => DEFAULT_API_URL)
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

export type StreamHandlers = {
  onStep?: (step: TraceStep) => void
  onAnswer?: (head: { status: AnswerStatus; label: string }) => void
  onDelta?: (text: string) => void
}

type StreamEvent = { event: string; data: unknown }

function parseEvent(block: string): StreamEvent | null {
  let event = "message"
  const data: string[] = []
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim()
    else if (line.startsWith("data:")) data.push(line.slice(5).trim())
  }
  if (data.length === 0) return null
  try {
    return { event, data: JSON.parse(data.join("\n")) }
  } catch {
    return null
  }
}

export async function streamChat(
  input: { conversationId: string | null; message: string },
  handlers: StreamHandlers = {},
): Promise<ChatResponse> {
  let response: Response
  try {
    const origin = await apiOrigin()
    response = await fetch(`${origin}/api/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: input.conversationId ?? undefined,
        message: input.message,
        stream: true,
      }),
    })
  } catch {
    throw new Error("The API is not reachable. Start it on port 4000 and try again.")
  }
  if (!response.ok) throw new Error(await readError(response))
  if (!response.body) throw new Error("The connection closed before the answer finished.")

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let done: ChatResponse | null = null

  function handle(block: string) {
    const parsed = parseEvent(block)
    if (!parsed) return
    const { event, data } = parsed
    if (event === "step") handlers.onStep?.(data as TraceStep)
    else if (event === "answer") handlers.onAnswer?.(data as { status: AnswerStatus; label: string })
    else if (event === "delta") handlers.onDelta?.((data as { text: string }).text)
    else if (event === "done") done = data as ChatResponse
    else if (event === "error") {
      throw new Error((data as { message?: string }).message ?? "The request could not be completed.")
    }
  }

  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      buffer += decoder.decode(chunk.value, { stream: true }).replace(/\r\n/g, "\n")
      let boundary = buffer.indexOf("\n\n")
      while (boundary !== -1) {
        handle(buffer.slice(0, boundary))
        buffer = buffer.slice(boundary + 2)
        boundary = buffer.indexOf("\n\n")
      }
    }
    if (buffer.trim()) handle(buffer)
  } catch (error) {
    // A dropped connection surfaces as a TypeError. Server error events are plain Errors.
    if (error instanceof TypeError) throw new Error("The connection closed before the answer finished.")
    throw error
  }

  if (!done) throw new Error("The connection closed before the answer finished.")
  return done
}
