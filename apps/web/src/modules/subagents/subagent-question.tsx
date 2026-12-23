import { Link } from "@tanstack/react-router"
import { NO, YES, type Question } from "@workbench/host-api"
import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useConversation, useHost } from "@/modules/connection"

/**
 * A Subagent's Question, in its row of the Subagents View: its choices,
 * Yes and No, or a field the row's width with Answer below it. Answering
 * keeps me in the Session I'm in; Open to answer opens the Subagent's,
 * as a long answer needs.
 */
export function SubagentQuestion({
  sessionId,
  now,
}: {
  sessionId: string
  now: number
}) {
  const question = useConversation(sessionId)?.question
  const host = useHost()
  const [error, setError] = useState<string>()
  if (!question) return null
  const answer = (text: string) => {
    setError(undefined)
    host
      .answerQuestion(sessionId, question.id, text)
      .catch((failed: Error) => setError(failed.message))
  }
  return (
    <div className="px-3 pb-2">
      <section
        aria-label="Question"
        data-subagent-question={question.id}
        className="ml-6 flex flex-col gap-2 border border-vermilion p-3"
      >
        <header className="flex items-baseline gap-2">
          <h4 className="min-w-0 flex-1 text-small font-medium wrap-anywhere">
            {question.title}
          </h4>
          {question.answersBy && (
            <TimesOut until={question.answersBy} now={now} />
          )}
        </header>
        {question.detail && (
          <p className="text-small text-muted-foreground wrap-anywhere">
            {question.detail}
          </p>
        )}
        <Answers
          key={question.id}
          sessionId={sessionId}
          question={question}
          answer={answer}
        />
        {error && (
          <p role="alert" className="text-small text-destructive">
            {error}
          </p>
        )}
      </section>
    </div>
  )
}

/** How a Question is answered: a choice, Yes or No, or what I write. */
function Answers({
  sessionId,
  question,
  answer,
}: {
  sessionId: string
  question: Question
  answer: (text: string) => void
}) {
  const [text, setText] = useState(question.prefill ?? "")
  const open = (
    <Link
      to="/sessions/$id"
      params={{ id: sessionId }}
      className="ml-auto text-small text-muted-foreground underline underline-offset-2 hover:text-ink"
    >
      Open to answer
    </Link>
  )
  if (question.kind === "text") {
    const onSubmit = (event: FormEvent) => {
      event.preventDefault()
      answer(text)
    }
    if (question.long) return <div className="flex">{open}</div>
    return (
      <form onSubmit={onSubmit} className="flex flex-col gap-2">
        <Input
          aria-label="Answer"
          placeholder={question.placeholder ?? "Your answer…"}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="flex items-center gap-2">
          <Button type="submit" size="sm">
            Answer
          </Button>
          {open}
        </div>
      </form>
    )
  }
  const choices =
    question.kind === "yes_no" ? [YES, NO] : (question.choices ?? [])
  return (
    <div className="flex flex-wrap items-center gap-2">
      {choices.map((choice, i) => (
        <Button
          key={choice}
          type="button"
          size="sm"
          variant={i === 0 ? "default" : "outline"}
          onClick={() => answer(choice)}
        >
          {choice}
        </Button>
      ))}
    </div>
  )
}

/** How long until the Question times out unanswered. */
function TimesOut({ until, now }: { until: number; now: number }) {
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  const shown = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
  return (
    <span className="shrink-0 text-small text-muted-foreground">
      Times out in {shown}
    </span>
  )
}
