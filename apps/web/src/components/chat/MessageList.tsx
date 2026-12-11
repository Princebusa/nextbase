import { useEffect, useRef } from "react"
import type { ChatResponse } from "../../lib/api"
import { AssistantMessage } from "./AssistantMessage"
import { UserMessage } from "./UserMessage"

export type TranscriptItem =
  | { id: string; role: "user"; content: string }
  | { id: string; role: "assistant"; response: ChatResponse }

export function MessageList({
  messages,
  phase,
}: {
  messages: TranscriptItem[]
  phase: "idle" | "sending" | "error"
}) {
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" })
  }, [messages, phase])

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
        {phase === "sending" ? (
          <p className="searching" role="status">
            Searching the docs
          </p>
        ) : null}
        <div ref={endRef} />
      </div>
    </div>
  )
}
