// Intent router. Decides what kind of message this is before any search or model call.
// Rules only: it is cheap, predictable, and testable. Anything not recognised is a docs question.

export type RecallScope = "context_check" | "last_question" | "all_questions" | "repeat_answer"

export type Intent =
  | { kind: "docs_question" }
  | { kind: "conversation"; scope: RecallScope }
  | { kind: "greeting" }
  | { kind: "thanks" }
  | { kind: "capabilities" }
  | { kind: "identity" }
  | { kind: "out_of_scope" }

const GREETING = /^\s*(hi|hello|hey|hiya|yo|hola|good (morning|afternoon|evening))(\s+(there|team|ampere|bot))?[\s!.,?]*$/i
const THANKS = /^\s*((ok(ay)?|great|cool|perfect|awesome|nice)[\s,!.]*)?(thanks|thank you|thx|ty|cheers|appreciate it)(\s+(a lot|so much|again))?[\s!.]*$/i
const CAPABILITIES = /\b(what can you (do|help)|what do you do|how can you help|what are you able to|what (can|do) i ask you)\b/i
const IDENTITY = /\bwho are you\b|\bwhat are you\b|\bare you (a |an )?(bot|human|real person|ai)\b/i

const CONTEXT_CHECK = [
  /\b(do|can|could|did|will) you\b[^?.!]{0,40}\b(remember|recall|have|see|know|keep|access)\b[^?.!]{0,40}\b(context|memory|history|past|previous|earlier|last|conversation|chat|what i (said|asked))\b/i,
  /\b(my|our) (past|previous|earlier|prior) (question|message|chat|conversation)s?\b/i,
  /\bdo you remember\b/i,
]
const LAST_QUESTION = [
  /\bwhat (was|is|were) (my|the|our) (last|previous|first|earlier|past)\b[^?.!]{0,20}\b(question|message|query|questions|messages)\b/i,
  /\bwhat did (i|we) (just )?(ask|say)\b/i,
  /\bmy (last|previous) (question|message)\b/i,
]
const ALL_QUESTIONS = [
  /\bwhat did (i|we) (talk|discuss|cover)\b/i,
  /\b(summari[sz]e|recap)\b[^?.!]{0,30}\b(chat|conversation|this|so far|what we)\b/i,
  /\bwhat (have )?we (talked|discussed|covered)\b/i,
  /\b(list|show) (all )?(my|the) (questions|messages)\b/i,
]
const REPEAT_ANSWER = [
  /\b(repeat|say) (that|it|your (last )?(answer|reply)) (again)?\b/i,
  /\bwhat did you (just )?(say|answer|reply)\b/i,
  /\bsay that again\b/i,
]

const OUT_OF_SCOPE = [
  /\b(write|compose|generate|make) (me )?(a |an |some )?(poem|story|essay|joke|song|haiku|limerick)\b/i,
  /\btell me a (joke|story)\b/i,
  /\b(weather|horoscope|lottery|recipe|stock price|sports? score|football|cricket score)\b/i,
  /\bwho (is|was) the (president|prime minister|ceo of (?!ampere))/i,
  /\bcapital of\b/i,
  /\btranslate\b[^?.!]{0,40}\b(into|to) \w+/i,
]

const any = (patterns: RegExp[], message: string) => patterns.some((pattern) => pattern.test(message))

export function classifyIntent(message: string): Intent {
  const text = message.trim()

  if (GREETING.test(text)) return { kind: "greeting" }
  if (THANKS.test(text)) return { kind: "thanks" }

  if (any(REPEAT_ANSWER, text)) return { kind: "conversation", scope: "repeat_answer" }
  if (any(ALL_QUESTIONS, text)) return { kind: "conversation", scope: "all_questions" }
  if (any(LAST_QUESTION, text)) return { kind: "conversation", scope: "last_question" }
  if (any(CONTEXT_CHECK, text)) return { kind: "conversation", scope: "context_check" }

  if (CAPABILITIES.test(text)) return { kind: "capabilities" }
  if (IDENTITY.test(text)) return { kind: "identity" }
  if (any(OUT_OF_SCOPE, text)) return { kind: "out_of_scope" }

  return { kind: "docs_question" }
}
