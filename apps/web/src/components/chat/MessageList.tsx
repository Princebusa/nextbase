import { useEffect, useRef } from "react"
import type { AnswerStatus, ChatResponse, TraceStep } from "../../lib/api"
import { AssistantMessage } from "./AssistantMessage"
import { StatusBadge } from "./StatusBadge"
import { liveLabel } from "./trace"
import { UserMessage } from "./UserMessage"

export type TranscriptItem =
  | { id: string; role: "user"; content: string }
  | { id: string; role: "assistant"; response: ChatResponse }

// The turn that is still arriving over the stream.
export type PendingTurn = {
  steps: TraceStep[]
  status: AnswerStatus | null
  label: string | null
  text: string
}

export function MessageList({
  messages,
  phase,
  pending,
}: {
  messages: TranscriptItem[]
  phase: "idle" | "sending" | "error"
  pending: PendingTurn | null
}) {
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" })
  }, [messages, phase, pending?.text, pending?.steps.length])

  return (
    <div className="transcript" aria-live="polite">
      <div className="thread">
        {messages.map((message) =>
          message.role === "user" ? (
            <UserMessage key={message.id} content={message.content} />
          ) : (
            <AssistantMessage key={message.id} turn={message.response} />
          ),
        )}
        {phase === "sending" && pending?.status ? (
          <article className="answer" data-status={pending.status} data-streaming="true">
            <StatusBadge status={pending.status} label={pending.label ?? ""} />
            <p className="answer-text">{pending.text}</p>
          </article>
        ) : null}
        {phase === "sending" && !pending?.status ? (
          <p className="searching" role="status">
            {liveLabel(pending?.steps ?? [])}
          </p>
        ) : null}
        <div ref={endRef} />
      </div>
    </div>
  )
}
