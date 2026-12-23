import { Link } from "@tanstack/react-router"
import { NO, YES, type Question } from "@workbench/host-api"
import { useEffect, useRef, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useConversation, useHost } from "@/modules/connection"

const LINK =
  "text-small text-indigo underline decoration-1 underline-offset-2 hover:text-ink"

/**
 * A Subagent's Question, in its row of the Subagents View, while it is
 * `blocked`: its choices, Yes and No, or a field the row's width with
 * Answer below it. Answering keeps me in the Session I'm in; Open to answer
 * opens the Subagent's, as a long answer needs. If the Question closes
 * before what I wrote is sent, answered elsewhere or timed out, the row
 * says so, with what I wrote.
 */
export function SubagentQuestion({
  sessionId,
  blocked,
  now,
}: {
  sessionId: string
  blocked: boolean
  now: number
}) {
  const [lost, setLost] = useState<string>()
  useEffect(() => {
    if (blocked) setLost(undefined)
  }, [blocked])
  if (blocked) return <Asked sessionId={sessionId} now={now} onLost={setLost} />
  if (!lost) return null
  return (
    <div className="px-3 pb-2">
      <p
        role="status"
        data-question-closed
        className="ml-6 text-small text-muted-foreground wrap-anywhere"
      >
        The Question closed before you answered, so “{lost}” wasn’t sent.
      </p>
    </div>
  )
}

/** The Question itself, while its Subagent waits on it. */
function Asked({
  sessionId,
  now,
  onLost,
}: {
  sessionId: string
  now: number
  onLost: (text: string) => void
}) {
  const question = useConversation(sessionId)?.question
  const host = useHost()
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)
  const written = useRef("")
  const sent = useRef(false)
  // Unmounted with words written and unsent: the Question closed on them.
  useEffect(
    () => () => {
      if (!sent.current && written.current.trim()) onLost(written.current)
    },
    [onLost]
  )
  if (!question) return null
  const answer = (text: string) => {
    setError(undefined)
    setPending(true)
    sent.current = true
    host
      .answerQuestion(sessionId, question.id, text)
      .catch((failed: Error) => {
        sent.current = false
        setError(failed.message)
      })
      .finally(() => setPending(false))
  }
  return (
    <div className="px-3 pb-2">
      <section
        aria-label="Question"
        data-subagent-question={question.id}
        className="ml-6 flex flex-col gap-2 border p-3"
      >
        <header className="flex items-baseline gap-2">
          <span aria-hidden className="size-2 shrink-0 bg-vermilion" />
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
          pending={pending}
          answer={answer}
          onWrite={(text) => (written.current = text)}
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
  pending,
  answer,
  onWrite,
}: {
  sessionId: string
  question: Question
  pending: boolean
  answer: (text: string) => void
  onWrite: (text: string) => void
}) {
  const [text, setText] = useState(question.prefill ?? "")
  const open = (
    <Link
      to="/sessions/$id"
      params={{ id: sessionId }}
      className={`ml-auto ${LINK}`}
    >
      Open to answer
    </Link>
  )
  if (question.kind === "text") {
    const onSubmit = (event: FormEvent) => {
      event.preventDefault()
      if (text.trim()) answer(text)
    }
    if (question.long) return <div className="flex">{open}</div>
    return (
      <form onSubmit={onSubmit} className="flex flex-col gap-2">
        <Input
          aria-label="Answer"
          placeholder={question.placeholder ?? "Your answer…"}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            onWrite(event.target.value)
          }}
        />
        <div className="flex items-center gap-2">
          <Button
            type="submit"
            size="sm"
            variant="outline"
            pending={pending}
            disabled={!text.trim()}
          >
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
    <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      {choices.map((choice) => (
        <Button
          key={choice}
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => answer(choice)}
          className="h-auto min-h-8 justify-start py-1 text-left whitespace-normal wrap-anywhere"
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
      {seconds === 0 ? (
        "Timing out…"
      ) : (
        <>
          Times out in <span className="font-mono">{shown}</span>
        </>
      )}
    </span>
  )
}
