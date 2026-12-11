import { z } from "zod"

export const chatRequestSchema = z.object({
  conversationId: z.string().trim().min(1).optional(),
  message: z.string().trim().min(1).max(2000),
  stream: z.boolean().optional(),
})

const sourceSchema = z.object({
  chunkId: z.string(),
  title: z.string(),
  section: z.string(),
  url: z.string().url(),
  quote: z.string(),
})

const traceDetailSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))

export const chatResponseSchema = z.object({
  conversationId: z.string(),
  messageId: z.string(),
  answer: z.object({
    text: z.string(),
    status: z.enum(["answered", "partial", "refused", "escalated", "clarification_needed", "conversation"]),
    label: z.enum(["Supported", "Partially supported", "Not documented", "Needs a person", "Need a detail", "From this chat"]),
  }),
  sources: z.array(sourceSchema),
  nextAction: z.object({
    type: z.enum(["none", "clarify", "human_support", "documentation"]),
    message: z.string().nullable(),
    contact: z.object({ label: z.string(), email: z.string(), href: z.string() }).optional(),
  }),
  run: z.object({
    id: z.string(),
    terminal: z.enum(["answered", "partial", "refused", "escalated", "clarification_needed", "conversation"]),
    stopReason: z.enum([
      "verified",
      "verified_partial",
      "policy_refused",
      "no_evidence",
      "unverified_draft",
      "policy_escalated",
      "needs_clarification",
      "conflict_disclosed",
      "conversation_answer",
      "out_of_scope",
    ]),
    steps: z.array(
      z.object({
        step: z.enum(["intake", "policy", "route", "memory", "rewrite", "retrieve", "expand_section", "judge", "draft", "verify"]),
        outcome: z.string(),
        detail: traceDetailSchema.optional(),
      }),
    ),
  }),
  meta: z.object({
    model: z.string(),
    modelCalls: z.number(),
    processingTimeMs: z.number(),
  }),
})
