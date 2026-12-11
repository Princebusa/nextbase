import { ArrowUp } from "lucide-react"
import { BorderBeam } from "border-beam"
import { useEffect, useId, useState } from "react"

// The beam is decoration. Stop it for people who ask their system for less motion.
function useAllowMotion(): boolean {
  const [allow, setAllow] = useState(true)
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setAllow(!query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])
  return allow
}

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
  const allowMotion = useAllowMotion()
  const tooLong = value.length > 2000
  const canSend = value.trim().length > 0 && !tooLong && !disabled

  return (
    <BorderBeam
      className={`composer-beam composer-beam-${placement}`}
      size="md"
      colorVariant="colorful"
      theme="dark"
      strength={1}
      active={allowMotion}
    >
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
    </BorderBeam>
  )
}
