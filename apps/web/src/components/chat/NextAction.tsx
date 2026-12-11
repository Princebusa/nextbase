import type { NextAction as NextActionValue } from "../../lib/api"

export function NextAction({
  nextAction,
  answerText,
}: {
  nextAction: NextActionValue
  answerText: string
}) {
  if (!nextAction.message || nextAction.type === "none") return null
  if (nextAction.message === answerText) return null
  return (
    <p className="next-action" data-type={nextAction.type}>
      {nextAction.message}
    </p>
  )
}
