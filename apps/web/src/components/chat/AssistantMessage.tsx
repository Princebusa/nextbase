import type { ChatResponse } from "../../lib/api"
import { NextAction } from "./NextAction"
import { SourceList } from "./SourceList"
import { StatusBadge } from "./StatusBadge"

export function AssistantMessage({ turn }: { turn: ChatResponse }) {
  return (
    <article className="answer" data-status={turn.answer.status}>
      <StatusBadge status={turn.answer.status} label={turn.answer.label} />
      <p className="answer-text">{turn.answer.text}</p>
      <SourceList sources={turn.sources} />
      <NextAction nextAction={turn.nextAction} answerText={turn.answer.text} />
    </article>
  )
}
