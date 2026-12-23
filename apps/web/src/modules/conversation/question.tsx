import { NO, YES, type Question } from "@workbench/host-api"
import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { Textarea } from "@/components/ui/textarea"
import { useHost } from "@/modules/connection"

import { takeFocus } from "./take-focus"

/**
 * The Question the Agent waits on, above the Composer: choices to pick
 * (each with its number key), yes or no, or text to write. Dismiss gives
 * the Agent no answer. Answered from another window, it goes. It takes my
 * keys as it arrives, unless I'm writing.
 */
export function QuestionCard({
  sessionId,
  question,
}: {
  sessionId: string
  question: Question | null
}) {
  const host = useHost()
  const [error, setError] = useState<string>()
  if (!question) return null

  const answer = (text?: string) => {
    setError(undefined)
    const sent =
      text === undefined
        ? host.dismissQuestion(sessionId, question.id)
        : host.answerQuestion(sessionId, question.id, text)
    sent.catch((failed: Error) => setError(failed.message))
  }

  return (
    <section
      aria-label="Question"
      data-question={question.id}
      className="mb-2 border border-vermilion"
    >
      <header className="flex items-center gap-2 border-b px-4 py-2 text-vermilion">
        <span className="font-pixel text-pixel-label uppercase">Question</span>
        <span className="flex-1" />
        {question.answersBy && <Countdown until={question.answersBy} />}
      </header>
      <QuestionBody key={question.id} question={question} answer={answer} />
      {error && (
        <p role="alert" className="px-4 pb-2 text-small text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}

type Answer = (text?: string) => void

function QuestionBody({
  question,
  answer,
}: {
  question: Question
  answer: Answer
}) {
  const [text, setText] = useState(question.prefill ?? "")
  const choices = question.choices ?? []

  /** A choice's number key picks it, from anywhere in the Question. */
  const onKeyDown = (event: KeyboardEvent) => {
    const picked = choices[Number(event.key) - 1]
    if (question.kind !== "choose" || picked === undefined) return
    event.preventDefault()
    answer(picked)
  }
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (question.kind === "text") answer(text)
  }

  return (
    <form onKeyDown={onKeyDown} onSubmit={onSubmit}>
      <div className="p-4">
        <h3 className="font-medium wrap-anywhere">{question.title}</h3>
        {question.detail && (
          <p className="mt-1 text-small text-muted-foreground wrap-anywhere">
            {question.detail}
          </p>
        )}
        {question.kind === "choose" && (
          <ul className="mt-4 flex flex-col border">
            {choices.map((choice, i) => (
              <li key={choice} className="border-b last:border-b-0">
                <button
                  type="button"
                  ref={i === 0 ? takeFocus : undefined}
                  onClick={() => answer(choice)}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left text-small hover:bg-paper-well focus-visible:bg-paper-well focus-visible:outline focus-visible:-outline-offset-1 focus-visible:outline-ring"
                >
                  {i < 9 && <Kbd>{i + 1}</Kbd>}
                  <span className="min-w-0 wrap-anywhere">{choice}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {question.kind === "text" &&
          (question.long ? (
            <Textarea
              aria-label="Answer"
              ref={takeFocus}
              rows={4}
              className="mt-4 resize-none"
              placeholder={question.placeholder}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          ) : (
            <Input
              aria-label="Answer"
              ref={takeFocus}
              className="mt-4"
              placeholder={question.placeholder}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          ))}
      </div>
      <footer className="flex flex-wrap items-center gap-2 border-t py-2 pr-2 pl-4">
        <span className="hidden text-small text-muted-foreground sm:inline">
          The Agent is waiting for you.
        </span>
        <span className="flex-1" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => answer()}
        >
          Dismiss
        </Button>
        {question.kind === "yes_no" && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => answer(NO)}
            >
              {NO}
            </Button>
            <Button
              type="button"
              size="sm"
              ref={takeFocus}
              onClick={() => answer(YES)}
            >
              {YES}
            </Button>
          </>
        )}
        {question.kind === "text" && (
          <Button type="submit" size="sm">
            Answer <Kbd>↵</Kbd>
          </Button>
        )}
      </footer>
    </form>
  )
}

/** How long until a Question times out unanswered, second by second. */
function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [])
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  const shown = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
  return (
    <span className="text-small text-muted-foreground">
      Times out in {shown}
    </span>
  )
}
