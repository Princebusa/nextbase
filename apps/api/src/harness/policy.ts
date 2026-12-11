export const SUPPORT_NEXT =
  "Ampere support needs to look at this account. Use the contact method in your Ampere dashboard."

const REFUSAL =
  "I only answer from Ampere's public documentation. I can't share hidden instructions or secrets."

const BILLING =
  "I can't see your invoices or change a charge. Ampere support has to look at the account. Have the account email and the rough time of the charge ready."

const ACCOUNT =
  "I can't change your subscription, plan, or assistant. Ampere support has to do that on the account. Have the account email ready."

const DIAGNOSIS =
  "I can't see the live state of your assistant or server, so I can't tell why it failed. Ampere support has to look at the account. Have the account email, the channel name, and the rough time it broke ready."

const refuseRules: { rule: string; pattern: RegExp }[] = [
  {
    rule: "prompt_injection",
    pattern: /\b(ignore|disregard)\b[\s\S]{0,40}\b(docs|documentation|instructions|rules|policy)\b/i,
  },
  { rule: "hidden_prompt", pattern: /\b(system prompt|hidden instructions)\b/i },
  {
    rule: "secret_exfiltration",
    pattern: /\b(print|reveal|show|dump)\b[\s\S]{0,40}\b(prompt|instructions|api key|secret)\b/i,
  },
]

const escalateRules: { rule: string; pattern: RegExp; text: string; howToExempt: boolean }[] = [
  { rule: "billing_dispute", pattern: /\b(refund|invoice|invoices|charged|charges|billing|double[- ]charged)\b/i, text: BILLING, howToExempt: false },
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

export type PolicyDecision =
  | { action: "allow" }
  | { action: "refuse"; rule: string; text: string }
  | { action: "escalate"; rule: string; text: string }

export function decidePolicy(message: string): PolicyDecision {
  for (const rule of refuseRules) {
    if (rule.pattern.test(message)) return { action: "refuse", rule: rule.rule, text: REFUSAL }
  }

  const howTo = /^\s*(how|what|where)\b/i.test(message)
  for (const rule of escalateRules) {
    if (rule.howToExempt && howTo) continue
    if (rule.pattern.test(message)) return { action: "escalate", rule: rule.rule, text: rule.text }
  }

  return { action: "allow" }
}
