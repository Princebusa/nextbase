import type { Express } from "express"
import { getConversation } from "../../db/conversations.js"
import { asyncRoute } from "../async-route.js"
import { HttpError } from "../errors.js"

export function registerConversations(app: Express) {
  app.get(
    "/api/v1/conversations/:id",
    asyncRoute(async (req, res) => {
      const id = req.params.id
      if (!id) throw new HttpError(404, "conversation_not_found", "That conversation does not exist.")
      const conversation = await getConversation(id)
      if (!conversation) throw new HttpError(404, "conversation_not_found", "That conversation does not exist.")

      res.json({
        conversationId: conversation.id,
        messages: conversation.messages.map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          status: message.status,
          label: message.label,
          sources: message.sources ?? [],
          nextAction: message.nextAction,
          runId: message.runId,
          createdAt: message.createdAt.toISOString(),
        })),
      })
    }),
  )
}
