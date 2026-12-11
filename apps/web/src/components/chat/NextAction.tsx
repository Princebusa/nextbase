import { ArrowUpRight, Headset } from "lucide-react"
import type { NextAction as NextActionValue, SupportContact } from "../../lib/api"

// Older saved answers have no contact on them, so a person-needed answer still gets the button.
const DEFAULT_CONTACT: SupportContact = {
  label: "Email human support",
  email: "support@ampere.sh",
  href: "mailto:support@ampere.sh",
}

export function NextAction({
  nextAction,
  answerText,
}: {
  nextAction: NextActionValue
  answerText: string
}) {
  if (nextAction.type === "human_support") {
    const contact = nextAction.contact ?? DEFAULT_CONTACT
    return (
      <aside className="support-card" aria-label="Human support">
        <span className="support-icon" aria-hidden="true">
          <Headset size={18} strokeWidth={2} />
        </span>
        <div className="support-copy">
          <p className="support-title">Talk to a human</p>
          {nextAction.message && nextAction.message !== answerText ? (
            <p className="support-text">{nextAction.message}</p>
          ) : null}
          <a className="support-button" href={contact.href}>
            <span>{contact.label}</span>
            <ArrowUpRight size={15} strokeWidth={2.4} aria-hidden="true" />
          </a>
          <p className="support-address">{contact.email}</p>
        </div>
      </aside>
    )
  }

  if (!nextAction.message || nextAction.type === "none") return null
  if (nextAction.message === answerText) return null
  return (
    <p className="next-action" data-type={nextAction.type}>
      {nextAction.message}
    </p>
  )
}
