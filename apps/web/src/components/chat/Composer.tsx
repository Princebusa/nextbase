import { ArrowUp } from "lucide-react"
import { useId } from "react"

export function Composer({
  value,
  onChange,
  onSend,
  disabled,
  placement,
}: {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  disabled: boolean
  placement: "hero" | "dock"
}) {
  const fieldId = useId()
  const tooLong = value.length > 2000
  const canSend = value.trim().length > 0 && !tooLong && !disabled

  return (
    <form
      className={placement === "hero" ? "composer-hero" : "composer-dock"}
      onSubmit={(event) => {
        event.preventDefault()
        if (canSend) onSend()
      }}
    >
      <label className="sr-only" htmlFor={fieldId}>
        Your question
      </label>
      <textarea
        id={fieldId}
        rows={placement === "hero" ? 3 : 2}
        value={value}
        placeholder={placement === "hero" ? "Type your question here" : "Ask a follow-up question"}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault()
            if (canSend) onSend()
          }
        }}
      />
      <div className="composer-actions">
        <button type="submit" className="send-circle" disabled={!canSend} aria-label="Send">
          <ArrowUp size={18} aria-hidden="true" />
        </button>
      </div>
      {tooLong ? <p className="limit">Keep the question under 2000 characters.</p> : null}
    </form>
  )
}
