import { readFile } from "node:fs/promises"

const base = process.env.PUBLIC_API_URL ?? "http://localhost:4000"

type Question = {
  id: number
  question: string
  setup?: string[]
  expectedStatus: string
  expectedStopReason: string
  expectNoRetrieve?: boolean
  expectRewrite?: boolean
  note: string
}

type ChatResponse = {
  conversationId: string
  answer: { status: string }
  run: { stopReason: string; steps: { step: string; outcome: string }[] }
}

const questions = JSON.parse(
  await readFile(new URL("./questions.json", import.meta.url), "utf8"),
) as Question[]

let failed = 0
for (const item of questions) {
  let conversationId: string | undefined
  for (const setup of item.setup ?? []) {
    const seeded = await ask(setup, conversationId)
    conversationId = seeded.conversationId
  }
  const response = await ask(item.question, conversationId)
  const retrieved = response.run.steps.some((step) => step.step === "retrieve")
  const rewritten = response.run.steps.some((step) => step.step === "rewrite" && step.outcome === "rewritten")
  const problems: string[] = []
  if (response.answer.status !== item.expectedStatus) {
    problems.push(`status ${response.answer.status} != ${item.expectedStatus}`)
  }
  if (response.run.stopReason !== item.expectedStopReason) {
    problems.push(`stopReason ${response.run.stopReason} != ${item.expectedStopReason}`)
  }
  if (item.expectNoRetrieve && retrieved) problems.push("retrieve ran")
  if (item.expectRewrite && !rewritten) problems.push("rewrite did not run")
  if (problems.length > 0) {
    failed += 1
    console.log(`FAIL ${item.id}: ${problems.join("; ")}`)
  } else {
    console.log(`PASS ${item.id}: ${item.expectedStatus}`)
  }
}

if (failed > 0) {
  console.error(`${failed} question(s) failed`)
  process.exit(1)
}

async function ask(message: string, conversationId?: string): Promise<ChatResponse> {
  const response = await fetch(`${base}/api/v1/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, conversationId }),
  })
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`HTTP ${response.status} for "${message}": ${body}`)
  }
  return (await response.json()) as ChatResponse
}
