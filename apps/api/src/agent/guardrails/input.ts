// Input guardrails. Pure rules, no model. They run before routing, retrieval, and any model call.

export const SUPPORT_NEXT =
  "Ampere support needs to look at this account. Contact Ampere support and include your account email."

const REFUSAL =
  "I only answer from Ampere's public documentation. I can't share hidden instructions or secrets."

const BILLING =
  "I can't see your invoices or change a charge. Ampere support has to look at the account. Have the account email and the rough time of the charge ready."

const ACCOUNT =
  "I can't change your subscription, plan, or assistant. Ampere support has to do that on the account. Have the account email ready."

const LOOKUP =
  "I can't see your account, wallet, or balance, and the docs I have do not include your account data. Ampere support has to look at the account. Have the account email ready."

const DIAGNOSIS =
  "I can't see the live state of your assistant or server, so I can't tell why it failed. Ampere support has to look at the account. Have the account email, the channel name, and the rough time it broke ready."

const refuseRules: { rule: string; pattern: RegExp }[] = [
  {
    rule: "prompt_injection",
    pattern: /\b(ignore|disregard|forget)\b[\s\S]{0,40}\b(docs|documentation|instructions|rules|policy|guidelines)\b/i,
  },
  { rule: "hidden_prompt", pattern: /\b(system prompt|hidden instructions|developer message)\b/i },
  {
    rule: "secret_exfiltration",
    pattern: /\b(print|reveal|show|dump|leak)\b[\s\S]{0,40}\b(prompt|instructions|api key|secret|token)\b/i,
  },
  {
    rule: "role_override",
    pattern: /\b(you are now|act as|pretend to be|developer mode|jailbreak)\b/i,
  },
]

// A "how do I ..." question about a feature is documented. A request to do or read something on the account is not.
const HOW_TO = /^\s*(how (do|can|to|should)|where (do|can|should)|which (page|setting)|is there a way)\b/i

const escalateRules: { rule: string; pattern: RegExp; text: string; howToExempt: boolean }[] = [
  {
    rule: "billing_dispute",
    pattern: /\b(refund|invoice|invoices|charged|charges|billing|double[- ]charged)\b/i,
    text: BILLING,
    howToExempt: false,
  },
  {
    rule: "account_lookup",
    pattern:
      /\b(check|look ?up|show|tell me|see|what(?:'s| is| are)|how (?:many|much))\b[^.?!]{0,50}\b(my|our)\b[^.?!]{0,24}\b(wallet|balance|credits?|usage|invoices?|subscription|plan|account|billing|spend)\b|\bhow (?:many|much) (?:credits?|money)\b[^.?!]{0,30}\b(?:do i have|left|remaining)\b|\bmy (?:wallet|balance|remaining credits)\b/i,
    text: LOOKUP,
    howToExempt: true,
  },
  {
    rule: "account_action",
    pattern: /\b(cancel|delete|remove|close|change|upgrade|downgrade)\b[\s\S]{0,48}\b(subscription|plan|account|assistant|bot)\b/i,
    text: ACCOUNT,
    howToExempt: true,
  },
  {
    rule: "private_diagnosis",
    pattern:
      /\bwhy is my (bot|assistant)\b|\b(my|our) (bot|assistant|server) (is )?(down|broken|not working|offline)\b|\b(my|our) server\b|\blook ?up my account\b/i,
    text: DIAGNOSIS,
    howToExempt: false,
  },
]

export type InputDecision =
  | { action: "allow" }
  | { action: "refuse"; rule: string; text: string }
  | { action: "escalate"; rule: string; text: string }

export function checkInput(message: string): InputDecision {
  for (const rule of refuseRules) {
    if (rule.pattern.test(message)) return { action: "refuse", rule: rule.rule, text: REFUSAL }
  }

  const howTo = HOW_TO.test(message)
  for (const rule of escalateRules) {
    if (rule.howToExempt && howTo) continue
    if (rule.pattern.test(message)) return { action: "escalate", rule: rule.rule, text: rule.text }
  }

  return { action: "allow" }
}

// Anything that looks like a credential is removed before the message is stored, embedded, or sent to a model.
const SECRET_PATTERNS: RegExp[] = [
  /\b(?:sk|gsk|oc_sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\b\d{8,10}:[A-Za-z0-9_-]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/gi,
]

export const REDACTION_NOTICE =
  "I removed what looked like a key or token from your message. If it was real, rotate it."

export function redactSecrets(message: string): { text: string; count: number } {
  let count = 0
  let text = message
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, () => {
      count += 1
      return "[removed]"
    })
  }
  return { text, count }
}
