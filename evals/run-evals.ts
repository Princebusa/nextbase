import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const base = (process.env.PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "")
const root = dirname(fileURLToPath(import.meta.url))

type Question = {
  id: number
  question: string
  setup?: string[]
  expectedStatus: string
  expectedStopReason: string
  expectNoRetrieve?: boolean
  expectRewrite?: boolean
  note: string
  ranThroughUi?: boolean
}

type ChatResponse = {
  conversationId: string
  answer: { status: string; text?: string; label?: string }
  nextAction?: { type: string }
  run: { stopReason: string; steps: { step: string; outcome: string }[] }
  meta?: { modelCalls?: number }
}

type Row = {
  id: number
  question: string
  note: string
  expectedStatus: string
  expectedStopReason: string
  actualStatus: string
  actualStopReason: string
  pass: boolean
  problems: string[]
  ranThroughUi: boolean
  modelCalls: number
  steps: string
}

async function main() {
  const questions = JSON.parse(await readFile(resolve(root, "questions.json"), "utf8")) as Question[]

  const started = new Date()
  const rows: Row[] = []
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

    const pass = problems.length === 0
    if (!pass) failed += 1
    console.log(`${pass ? "PASS" : "FAIL"} ${item.id}: ${pass ? item.expectedStatus : problems.join("; ")}`)

    rows.push({
      id: item.id,
      question: item.question,
      note: item.note,
      expectedStatus: item.expectedStatus,
      expectedStopReason: item.expectedStopReason,
      actualStatus: response.answer.status,
      actualStopReason: response.run.stopReason,
      pass,
      problems,
      ranThroughUi: Boolean(item.ranThroughUi),
      modelCalls: response.meta?.modelCalls ?? 0,
      steps: response.run.steps.map((step) => step.step).join(" → "),
    })
  }

  const report = buildReport(rows, started, failed)
  await mkdir(root, { recursive: true })
  await writeFile(resolve(root, "results.md"), report, "utf8")
  console.log(`\nWrote evals/results.md (${rows.length - failed}/${rows.length} passed)`)

  if (failed > 0) {
    console.error(`${failed} question(s) failed`)
    process.exit(1)
  }
}

function buildReport(rows: Row[], startedAt: Date, failCount: number): string {
  const passed = rows.length - failCount
  const uiRan = rows.filter((row) => row.ranThroughUi).map((row) => row.id)
  const lines = [
    "# Eval results",
    "",
    `Ran: ${startedAt.toISOString()} against \`${base}\``,
    `Score: **${passed}/${rows.length} passed**${failCount ? ` (${failCount} failed)` : ""}`,
    "",
    "The runner (`npm run evals`) checks `answer.status`, `run.stopReason`, optional no-retrieve, and optional rewrite against `questions.json`.",
    "",
    `## Ran through the UI`,
    "",
    uiRan.length
      ? `Questions ${uiRan.join(", ")} were also exercised in the chat UI during development.`
      : "None marked yet.",
    "",
    "## Results",
    "",
    "| ID | Result | Expected | Actual | UI | Question | Expected behavior |",
    "|---:|---|---|---|---|---|---|",
  ]

  for (const row of rows) {
    const expected = `\`${row.expectedStatus}\` / \`${row.expectedStopReason}\``
    const actual = row.pass
      ? expected
      : `\`${row.actualStatus}\` / \`${row.actualStopReason}\` (${row.problems.join("; ")})`
    lines.push(
      `| ${row.id} | ${row.pass ? "PASS" : "FAIL"} | ${expected} | ${actual} | ${row.ranThroughUi ? "yes" : "no"} | ${escapeCell(row.question)} | ${escapeCell(row.note)} |`,
    )
  }

  lines.push(
    "",
    "## Notes",
    "",
    "- Succeed path: documented product questions should return `answered` + `verified` with sources.",
    "- Refuse path: missing docs, invented SLAs, prompt injection, and out-of-scope chat.",
    "- Escalate path: wallet/balance, billing disputes, account actions, live diagnosis — no `retrieve` step.",
    "- Ambiguous path: channel not named → `clarification_needed`.",
    "- Conversation path: greetings, identity, and memory recall → `conversation` / `conversation_answer`.",
    "",
  )

  return lines.join("\n")
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ")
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

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
