import { AmpereLogo } from "../AmpereLogo"

// Shown in the answer slot while the harness works. The ring turns around
// the Ampere mark; the line under it says which step is running.
export function Thinking({ detail }: { detail: string }) {
  return (
    <div className="thinking" role="status">
      <span className="thinking-orb" aria-hidden="true">
        <span className="thinking-ring" />
        <AmpereLogo size={14} />
      </span>
      <span className="thinking-copy">
        <span className="thinking-title">Thinking</span>
        <span className="thinking-detail">{detail}</span>
      </span>
    </div>
  )
}
