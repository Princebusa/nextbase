import { describe, expect, test } from "bun:test"
import { emptyMemory, recordTurn } from "../memory/memory.js"
import { classifyIntent } from "./intent.js"
import { replyFor } from "./replies.js"

describe("intent router", () => {
  test("treats the screenshot question as a question about this chat", () => {
    expect(classifyIntent("do you have context about my past question?")).toEqual({ kind: "conversation", scope: "context_check" })
    expect(classifyIntent("can you remember what I asked earlier")).toEqual({ kind: "conversation", scope: "context_check" })
  })

  test("recognises recall questions", () => {
    expect(classifyIntent("what was my last question?")).toEqual({ kind: "conversation", scope: "last_question" })
    expect(classifyIntent("what did we talk about")).toEqual({ kind: "conversation", scope: "all_questions" })
    expect(classifyIntent("summarize our conversation")).toEqual({ kind: "conversation", scope: "all_questions" })
    expect(classifyIntent("say that again")).toEqual({ kind: "conversation", scope: "repeat_answer" })
  })

  test("recognises small talk", () => {
    expect(classifyIntent("hi").kind).toBe("greeting")
    expect(classifyIntent("Hello there!").kind).toBe("greeting")
    expect(classifyIntent("thanks!").kind).toBe("thanks")
    expect(classifyIntent("what can you help with?").kind).toBe("capabilities")
    expect(classifyIntent("who are you").kind).toBe("identity")
  })

  test("sends clearly unrelated requests to out of scope", () => {
    expect(classifyIntent("write me a poem about cats").kind).toBe("out_of_scope")
    expect(classifyIntent("what's the weather today").kind).toBe("out_of_scope")
  })

  test("leaves product questions for the docs", () => {
    expect(classifyIntent("How do I connect Telegram?").kind).toBe("docs_question")
    expect(classifyIntent("Does Ampere support Discord threads?").kind).toBe("docs_question")
    expect(classifyIntent("Where do I see previous messages in Telegram?").kind).toBe("docs_question")
  })
})

describe("conversation replies", () => {
  const source = { chunkId: "c1", title: "Telegram", section: "Setup", url: "https://docs.ampere.sh/x", quote: "x".repeat(20) }

  test("says honestly when the chat has no earlier question", () => {
    const reply = replyFor({ kind: "conversation", scope: "context_check" }, emptyMemory(), [])
    expect(reply.text).toContain("start of our conversation")
    expect(reply.status).toBe("conversation")
  })

  test("recalls the last question, its outcome, and what it knows", () => {
    const memory = recordTurn(emptyMemory(), { question: "How do I connect Telegram?", status: "answered", sources: [source] })
    const reply = replyFor({ kind: "conversation", scope: "context_check" }, memory, [])
    expect(reply.text).toContain("How do I connect Telegram?")
    expect(reply.text).toContain("answered it from the docs (Telegram)")
    expect(reply.text).toContain("Telegram")
  })

  test("meta questions are not counted as the user's last question", () => {
    let memory = recordTurn(emptyMemory(), { question: "How do I connect Telegram?", status: "answered", sources: [source] })
    memory = recordTurn(memory, { question: "do you have context about my past question?", status: "conversation", sources: [] })
    const reply = replyFor({ kind: "conversation", scope: "last_question" }, memory, [])
    expect(reply.text).toContain("How do I connect Telegram?")
  })

  test("lists earlier questions in order", () => {
    let memory = recordTurn(emptyMemory(), { question: "How do I connect Telegram?", status: "answered", sources: [source] })
    memory = recordTurn(memory, { question: "What does BYOK mean?", status: "refused", sources: [] })
    const reply = replyFor({ kind: "conversation", scope: "all_questions" }, memory, [])
    expect(reply.text).toContain("1. How do I connect Telegram?")
    expect(reply.text).toContain("2. What does BYOK mean?")
  })

  test("repeats the last assistant answer from the transcript", () => {
    const reply = replyFor({ kind: "conversation", scope: "repeat_answer" }, emptyMemory(), [
      { role: "user", content: "q" },
      { role: "assistant", content: "Paste the token into Channels." },
    ])
    expect(reply.text).toContain("Paste the token into Channels.")
  })
})
