import type { Prisma } from "@prisma/client"
import type { HistoryMessage, NextAction, SourceCitation, TraceEvent } from "../domain.js"
import { newId } from "../ids.js"
import { prisma } from "./client.js"

export async function createConversation(): Promise<string> {
  const id = newId("conv")
  await prisma.conversation.create({ data: { id } })
  return id
}

export async function conversationExists(id: string): Promise<boolean> {
  const row = await prisma.conversation.findUnique({ where: { id }, select: { id: true } })
  return row !== null
}

export async function loadHistory(conversationId: string, limit: number): Promise<HistoryMessage[]> {
  const rows = await prisma.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { role: true, content: true },
  })
  return rows.reverse().flatMap((row) => {
    if (row.role !== "user" && row.role !== "assistant") return []
    return [{ role: row.role, content: row.content }]
  })
}

export async function appendMessage(input: {
  conversationId: string
  role: "user" | "assistant"
  content: string
  status?: string | null
  label?: string | null
  sources?: SourceCitation[] | null
  nextAction?: NextAction | null
  runId?: string | null
}): Promise<string> {
  const id = newId("msg")
  await prisma.message.create({
    data: {
      id,
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      status: input.status ?? null,
      label: input.label ?? null,
      sources: (input.sources ?? undefined) as Prisma.InputJsonValue | undefined,
      nextAction: (input.nextAction ?? undefined) as Prisma.InputJsonValue | undefined,
      runId: input.runId ?? null,
    },
  })
  return id
}

export async function saveRun(input: {
  id: string
  conversationId: string
  terminal: string
  stopReason: string
  trace: TraceEvent[]
  modelCalls: number
  latencyMs: number
}): Promise<void> {
  await prisma.run.create({
    data: {
      id: input.id,
      conversationId: input.conversationId,
      terminal: input.terminal,
      stopReason: input.stopReason,
      trace: input.trace as unknown as Prisma.InputJsonValue,
      modelCalls: input.modelCalls,
      latencyMs: input.latencyMs,
    },
  })
}

export async function getConversation(id: string) {
  return prisma.conversation.findUnique({
    where: { id },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  })
}
