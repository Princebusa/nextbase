import { BookOpen, PenSquare } from "lucide-react"
import { AmpereLogo } from "../AmpereLogo"

export function Sidebar({
  onNewChat,
  recent,
}: {
  onNewChat: () => void
  recent: string | null
}) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <AmpereLogo size={16} />
        </span>
        Ampere
      </div>

      <button type="button" className="new-chat" onClick={onNewChat}>
        <PenSquare size={16} aria-hidden="true" />
        <span>New chat</span>
        <kbd>Ctrl N</kbd>
      </button>

      <div className="recent">
        <p className="side-label">Recent</p>
        {recent ? (
          <p className="recent-item" title={recent}>
            {recent}
          </p>
        ) : (
          <p className="recent-empty">No chats yet</p>
        )}
      </div>

      <a className="side-link" href="https://docs.ampere.sh/docs" target="_blank" rel="noreferrer">
        <BookOpen size={16} aria-hidden="true" />
        Ampere docs
      </a>
    </aside>
  )
}
