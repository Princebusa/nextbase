import type { AnswerStatus } from "../../lib/api"

export function StatusBadge({ status, label }: { status: AnswerStatus; label: string }) {
  return (
    <p className="status-label" data-status={status}>
      {label}
    </p>
  )
}
