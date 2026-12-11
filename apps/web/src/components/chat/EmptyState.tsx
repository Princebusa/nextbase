import type { LucideIcon } from "lucide-react"
import { Bot, CalendarClock, Coins, KeyRound, Send } from "lucide-react"

const CARDS: { title: string; text: string; question: string; icon: LucideIcon }[] = [
  {
    title: "First assistant",
    text: "Create an OpenClaw assistant with the documented setup.",
    question: "How do I create my first OpenClaw assistant?",
    icon: Bot,
  },
  {
    title: "Credits",
    text: "How Ampere credits convert and get used.",
    question: "How do Ampere credits work?",
    icon: Coins,
  },
  {
    title: "Telegram",
    text: "Connect a bot with the documented channel steps.",
    question: "How can I connect Telegram?",
    icon: Send,
  },
  {
    title: "Scheduled jobs",
    text: "Set up recurring work your assistant can run.",
    question: "How do I create scheduled jobs?",
    icon: CalendarClock,
  },
  {
    title: "BYOK",
    text: "What bring your own key means for credits.",
    question: "What is BYOK?",
    icon: KeyRound,
  },
]

export function EmptyState({ onPick, disabled }: { onPick: (question: string) => void; disabled: boolean }) {
  return (
    <div className="card-grid">
      {CARDS.map((card) => {
        const Icon = card.icon
        return (
          <button
            key={card.question}
            type="button"
            className="suggest-card"
            disabled={disabled}
            onClick={() => onPick(card.question)}
          >
            <span className="card-icon" aria-hidden="true">
              <Icon size={18} />
            </span>
            <span className="card-title">{card.title}</span>
            <span className="card-text">{card.text}</span>
          </button>
        )
      })}
    </div>
  )
}
