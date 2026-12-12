# Agent design

This is how one customer message becomes one checkable answer. The code lives in `apps/api/src/agent`.

## Principles

1. Code owns every transition and budget. The model only rewrites a query, judges coverage, or drafts text.
2. A draft is never shown until the output guardrails pass.
3. The agent never states a product fact that did not come from a retrieved passage. Fixed replies (greetings, refusals, escalations) make no product claim.
4. Memory holds only what the user said and what the agent verified. It is context, never evidence.
5. Every step is recorded, so a bad answer can be traced to the step that allowed it.

## Layers

```
apps/api/src
  http/            transport only: routes, SSE streaming, rate limit, error shape
  agent/
    index.ts       createAgent(): load memory -> run harness -> record turn -> save memory
    harness/       runner (orchestrator), budgets, trace, result, turn
      steps/       rewrite, judge, draft
    router/        intent classification, replies for non-docs messages, retrieval signals
    guardrails/    input (refuse, escalate, redact secrets), output (quotes, figures, links, claims)
    memory/        facts and a ledger of past turns behind a MemoryStore port
    context/       prompt builder with token budgets, system prompts
    tools/         search-docs, expand-section
  db/              Postgres (transcript, memory row), Qdrant (vectors)
  llm/             Groq adapter with model failover
  embed/           local MiniLM embeddings
  ingestion/       fetch, chunk, embed, upsert
  compose.ts       the only place that wires adapters to the agent's ports
```

Dependencies point inward: `http` calls `agent`; `agent` knows `HarnessDeps` and `MemoryStore` interfaces, not Prisma, Qdrant, or Groq. Tests run the whole agent with fakes.

## One turn

```
message
  intake            redact keys and tokens before anything is stored or sent to a model
  input guardrails  refuse (injection, role override, secrets) or escalate (billing, wallet, account actions, live diagnosis)
  router            conversation recall | greeting | thanks | capabilities | identity | out of scope | docs question
  rewrite           resolve "it" and "that" using recent turns and memory (model, optional)
  search_docs       embed, query Qdrant, drop passages under the score floor
  judge             rules and scores first; a model only when the score is not decisive
  refine / expand   one second search, one section expansion, both budgeted
  draft             model writes text and quotes from the chunks it was shown
  output guardrails see below; one repair with the exact reasons, then refuse
  result            answered | partial | refused | escalated | clarification_needed | conversation
```

Only the docs path uses the model. Conversation, small talk, escalation, and refusal cost zero model calls.

## Guardrails

Input (`guardrails/input.ts`):

| Rule | Result |
|---|---|
| Prompt injection, hidden prompt, secret exfiltration, role override | refuse, before search |
| Wallet, balance, credits left, usage, invoices | escalate to a person |
| Cancel or change subscription, plan, assistant | escalate |
| "Why is my bot down?" (live state we cannot see) | escalate |
| API key, bot token, JWT in the message | removed before storage, embedding, and model calls; the user is told |

"How do I change my plan?" and "Where do I check my credits?" are documented how-to questions and go to the docs.

Output (`guardrails/output.ts`), all must pass:

| Check | Why |
|---|---|
| At least one quote is verbatim from a passage the model was shown | citations are real |
| Every price, percentage, and large number appears in a cited passage or in the user's question | no invented figures |
| Every link is in a cited passage or on the docs host | no invented links |
| No "I checked / changed / cancelled your account" | the agent has no account access |
| Markdown and chunk ids are stripped | the UI shows plain text |

A quote that is not verbatim is dropped and counted. If a check fails, the model gets one repair attempt with the exact reasons. If it fails again the turn is `refused` with `unverified_draft`.

## Memory

`memory/` keeps, per conversation, in a JSON column on `conversations`:

- `facts`: the channel the user named (Telegram, Discord, WhatsApp), whether they use their own key, and the last documented topic.
- `ledger`: the last 30 turns, each with the question, its outcome, and the topic.

Facts come from regex over the user's own words. The last topic comes from the sources of a verified answer. Nothing is written by the model.

Uses:

- "How do I connect my bot?" after "I use Telegram" does not ask which channel, and searches for Telegram.
- "Do you have context about my past question?" and "what did we talk about?" are answered from the ledger, not the docs.
- The rewrite, judge, and draft prompts include a short memory block, marked as not evidence.

A failing memory store is logged and the turn still completes. A corrupt row is replaced by an empty memory.

## Context and budgets

`context/builder.ts` builds every prompt. Each call has a token budget (`CONTEXT_MAX_INPUT_TOKENS`, estimated at 4 characters per token). When the prompt is too large it drops, in order:

1. recent turns
2. memory
3. the lowest-ranked chunks (the best chunk is always kept, shortened if needed)

The draft trace step records `contextTokens`, `chunks`, and `droppedChunks`. Quotes are verified against exactly the chunks the model saw.

## Budgets and failure

Per turn: 12 steps, 2 retrievals, 1 section expansion, 4 model calls, 1 repair, 20 seconds. Exceeding the time or step budget returns 504. A model that cannot return valid JSON twice returns 502. A provider outage returns 503. The route turns these into a typed error, never into a guessed answer.

## How the UI reflects these policies

- **Status label** on every answer (`Supported`, `Not documented`, `Needs a person`, `Need a detail`, `From this chat`) so the limit is visible without reading the JSON.
- **Sources** are TOC/section buttons linking to the cited docs page — the checkable evidence, not a decorative list.
- **Next step** for escalations is a distinct **Talk to a human** card with `mailto:support@ampere.sh`, not buried in the paragraph.
- **Thinking** state shows the live harness step while the turn runs; the API still returns full `run.steps` for reviewers.

## Three decisions we are least sure about

1. **Retrieval score floors (`0.30` / `0.72`)** — chosen as starting values for MiniLM + cosine. They have not been calibrated on a large labeled set, so borderline docs questions may refuse or over-retrieve.
2. **Rule-based intent routing** — cheap and testable, but unknown phrasings fall through to the docs path and may `refuse` instead of clarifying. A small classifier might be smoother, at the cost of another model call and less predictability.
3. **Quote tolerance in the output guardrail** — one non-verbatim quote is dropped if another quote still binds. That avoids brittle refusals on minor paraphrase, but a wrong dropped quote could hide that the model drifted. Tightening to “all quotes must bind” would refuse more often.

## What is not done

- Score floors still need calibration against `evals/questions.json` after more live runs.
- Text before the first `##` heading of a page is not chunked yet.
- Intent routing stays rule-based by design for now (see decision 2 above).
