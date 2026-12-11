import { useCallback, useEffect, useState } from "react"
import { streamChat, type ChatResponse } from "../../lib/api"
import { Composer } from "./Composer"
import { EmptyState } from "./EmptyState"
import { ErrorBanner } from "./ErrorBanner"
import { Header } from "./Header"
import { MessageList, type PendingTurn, type TranscriptItem } from "./MessageList"
import { Sidebar } from "./Sidebar"

const STORAGE_KEY = "ampere-support-chat"

type Session = {
  conversationId: string | null
  messages: TranscriptItem[]
}

function loadSession(): Session {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return { conversationId: null, messages: [] }
    const parsed = JSON.parse(raw) as Session
    if (!parsed || !Array.isArray(parsed.messages)) return { conversationId: null, messages: [] }
    return {
      conversationId: typeof parsed.conversationId === "string" ? parsed.conversationId : null,
      messages: parsed.messages,
    }
  } catch {
    return { conversationId: null, messages: [] }
  }
}

function assistantItem(response: ChatResponse): TranscriptItem {
  return { id: response.messageId, role: "assistant", response }
}

export function ChatPage() {
  const initial = loadSession()
  const [conversationId, setConversationId] = useState<string | null>(initial.conversationId)
  const [messages, setMessages] = useState<TranscriptItem[]>(initial.messages)
  const [draft, setDraft] = useState("")
  const [phase, setPhase] = useState<"idle" | "sending" | "error">("idle")
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingTurn | null>(null)

  const reset = useCallback(() => {
    setConversationId(null)
    setMessages([])
    setDraft("")
    setPhase("idle")
    setError(null)
    setPending(null)
    sessionStorage.removeItem(STORAGE_KEY)
  }, [])

  useEffect(() => {
    const session: Session = { conversationId, messages }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  }, [conversationId, messages])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "n") {
        event.preventDefault()
        reset()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [reset])

  async function send(text: string) {
    const message = text.trim()
    if (!message || message.length > 2000 || phase === "sending") return

    const last = messages.at(-1)
    const alreadyShown = phase === "error" && last?.role === "user" && last.content === message
    if (!alreadyShown) {
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: "user", content: message }])
    }

    setDraft("")
    setError(null)
    setPhase("sending")
    setPending({ steps: [], status: null, label: null, text: "" })

    try {
      const response = await streamChat(
        { conversationId, message },
        {
          onStep: (step) =>
            setPending((current) => (current ? { ...current, steps: [...current.steps, step] } : current)),
          onAnswer: (head) =>
            setPending((current) => (current ? { ...current, status: head.status, label: head.label } : current)),
          onDelta: (text) =>
            setPending((current) => (current ? { ...current, text: current.text + text } : current)),
        },
      )
      setConversationId(response.conversationId)
      setMessages((current) => [...current, assistantItem(response)])
      setPending(null)
      setPhase("idle")
    } catch (caught) {
      setPending(null)
      setPhase("error")
      setError(caught instanceof Error ? caught.message : "The request could not be completed.")
    }
  }

  function retry() {
    const lastUser = [...messages].reverse().find((message) => message.role === "user")
    if (lastUser && lastUser.role === "user") void send(lastUser.content)
  }

  const recent = messages.find((message) => message.role === "user")
  const recentTitle = recent && recent.role === "user" ? recent.content : null
  const isEmpty = messages.length === 0

  return (
    <div className="app-shell">
      <Sidebar onNewChat={reset} recent={recentTitle} />
      <div className="stage">
        <Header />
        {isEmpty ? (
          <div className="welcome-scroll">
            <div className="welcome">
              <h1>What can I help you with?</h1>
              <p className="welcome-lead">
                Ask about setting up or running your Ampere assistant. Answers come from the official Ampere docs, with
                links to the pages they came from.
              </p>
              <Composer
                placement="hero"
                value={draft}
                onChange={setDraft}
                onSend={() => void send(draft)}
                disabled={phase === "sending"}
              />
              {phase === "error" && error ? <ErrorBanner message={error} onRetry={retry} /> : null}
              <EmptyState onPick={(question) => void send(question)} disabled={phase === "sending"} />
            </div>
          </div>
        ) : (
          <div className="chat-column">
            <MessageList messages={messages} phase={phase} pending={pending} />
            {phase === "error" && error ? <ErrorBanner message={error} onRetry={retry} /> : null}
            <Composer
              placement="dock"
              value={draft}
              onChange={setDraft}
              onSend={() => void send(draft)}
              disabled={phase === "sending"}
            />
          </div>
        )}
      </div>
    </div>
  )
}
