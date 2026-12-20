import type { Event, Question, Unanswered } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import type { Agents, Clock } from "./ports/index.ts"

export class AlreadyAnswered extends Error {
  constructor() {
    super("That Question was already answered.")
  }
}

/** How a Question closes: with an answer, or unanswered and why. */
type Closing = { answer: string } | { unanswered: Unanswered }

/**
 * A Session's Questions (contexts/sessions/CONTEXT.md). The Agent asks one
 * and waits; it closes on the first answer from any Client, when a person
 * dismisses it, when its time limit runs out by the Host's clock, or when
 * its Run ends. The Agent hears how, whichever it is.
 */
export function createQuestions(
  agents: Agents,
  record: (session: Session, event: Event) => void,
  clock: Clock
) {
  /** Cancels each waiting Question's time limit, by Session. */
  const timers = new Map<string, () => void>()

  const close = (session: Session, questionId: string, how: Closing) => {
    timers.get(session.id)?.()
    timers.delete(session.id)
    record(session, { type: "question_answered", questionId, ...how })
    const answer = "answer" in how ? how.answer : undefined
    return agents.answer(session.id, questionId, answer)
  }

  return {
    /** The Agent asked `question`: it waits, for its time limit at most. */
    asked(session: Session, question: Question) {
      const { id, timeLimit } = question
      const answersBy = timeLimit && clock.now() + timeLimit
      record(session, {
        type: "question_asked",
        question: answersBy ? { ...question, answersBy } : question,
      })
      if (!timeLimit) return
      const timesOut = () => {
        if (session.question?.id !== id) return
        void close(session, id, { unanswered: "timed_out" }).catch(() => {})
      }
      timers.set(session.id, clock.after(timeLimit, timesOut))
    },

    /** Close the Question `questionId`, unless it closed already. */
    close(session: Session, questionId: string, how: Closing) {
      if (session.question?.id !== questionId) throw new AlreadyAnswered()
      return close(session, questionId, how)
    },

    /** Its Run is ending: a Question still waiting closes unanswered. */
    async end(session: Session) {
      const question = session.question
      if (!question) return
      await close(session, question.id, { unanswered: "ended" }).catch(() => {})
    },

    /** The Host is closing: no time limit runs out after it. */
    dispose() {
      for (const cancel of timers.values()) cancel()
      timers.clear()
    },
  }
}
