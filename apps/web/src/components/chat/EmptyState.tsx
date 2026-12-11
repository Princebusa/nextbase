import type { LucideIcon } from "lucide-react"
import { Bot, CalendarClock, Coins, KeyRound, Send } from "lucide-react"

// Each button sends exactly the question it shows.
const STARTERS: { question: string; icon: LucideIcon }[] = [
  { question: "How do I create my first assistant?", icon: Bot },
  { question: "How do I connect Telegram?", icon: Send },
  { question: "How do Ampere credits work?", icon: Coins },
  { question: "How do I set up scheduled jobs?", icon: CalendarClock },
  { question: "What does bring your own key (BYOK) mean?", icon: KeyRound },
]

export function EmptyState({ onPick, disabled }: { onPick: (question: string) => void; disabled: boolean }) {
  return (
    <section className="starter" aria-labelledby="starter-title">
      <h2 id="starter-title" className="starter-title">
        Not sure what to ask? Start with one of these.
      </h2>
      <ul className="starter-list">
        {STARTERS.map(({ question, icon: Icon }) => (
          <li key={question}>
            <button type="button" className="starter-chip" disabled={disabled} onClick={() => onPick(question)}>
              <span className="starter-icon" aria-hidden="true">
                <Icon size={15} />
              </span>
              {question}
            </button>
          </li>
        ))}
      </ul>
      <p className="starter-note">I can't see your account, wallet, or billing. For those, I'll point you to Ampere support.</p>
    </section>
  )
}
