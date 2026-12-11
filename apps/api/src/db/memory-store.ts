import type { Prisma } from "@prisma/client"
import { parseMemory } from "../agent/memory/memory.js"
import type { MemoryStore } from "../agent/memory/types.js"
import { prisma } from "./client.js"

export const postgresMemoryStore: MemoryStore = {
  async load(conversationId) {
    const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { memory: true } })
    return parseMemory(row?.memory)
  },
  async save(conversationId, memory) {
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { memory: memory as unknown as Prisma.InputJsonValue },
    })
  },
}
