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

/** A Question the Host asks for something other than the Agent. */
export type HostQuestion = Pick<Question, "title" | "detail"> & {
  choices: readonly string[]
}

/**
 * A Session's Questions (contexts/sessions/CONTEXT.md). The Agent asks one
 * and waits; it closes on the first answer from any Client, when a person
 * dismisses it, when its time limit runs out by the Host's clock, or when
 * its Run ends. The Agent hears how, whichever it is. The Host can ask one
 * too, while the Agent waits on a tool: `ask` hears how that one closes.
 */
export function createQuestions(
  agents: Agents,
  record: (session: Session, event: Event) => void,
  clock: Clock
) {
  /** Cancels each waiting Question's time limit, by Session. */
  const timers = new Map<string, () => void>()

  /** Who hears how each Question the Host asked closes, by its id. */
  const asking = new Map<string, (answer?: string) => void>()
  /** The last Question the Host asked in each Session, once it has closed. */
  const turns = new WeakMap<Session, Promise<unknown>>()
  let asks = 0

  const close = (session: Session, questionId: string, how: Closing) => {
    timers.get(session.id)?.()
    timers.delete(session.id)
    record(session, { type: "question_answered", questionId, ...how })
    const answer = "answer" in how ? how.answer : undefined
    const heard = asking.get(questionId)
    if (!heard) return agents.answer(session.id, questionId, answer)
    asking.delete(questionId)
    heard(answer)
    return Promise.resolve()
  }

  /** Ask `question` now, and hear its answer, or that it got none. */
  const askNow = (
    session: Session,
    { title, detail, choices }: HostQuestion,
    signal?: AbortSignal
  ) => {
    // A Session shows one Question: the Agent's own comes first.
    if (signal?.aborted || session.question) return Promise.resolve(undefined)
    return new Promise<string | undefined>((answered) => {
      const id = `host-${clock.now()}-${++asks}`
      const giveUp = () => {
        if (session.question?.id === id)
          void close(session, id, { unanswered: "ended" })
      }
      asking.set(id, (answer) => {
        signal?.removeEventListener("abort", giveUp)
        answered(answer)
      })
      signal?.addEventListener("abort", giveUp)
      record(session, {
        type: "question_asked",
        question: {
          id,
          title,
          ...(detail ? { detail } : {}),
          kind: "choose",
          choices: [...choices],
        },
      })
    })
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

    /**
     * The Host asks `question` in `session`, after any it is asking there.
     * Undefined if it gets no answer, or `signal` aborts first.
     */
    ask(session: Session, question: HostQuestion, signal?: AbortSignal) {
      const before = turns.get(session) ?? Promise.resolve()
      const answer = before.then(() => askNow(session, question, signal))
      turns.set(session, answer)
      return answer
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

    /** The use cases of a Session's Questions, for the Session `find` finds. */
    answering(find: (id: string) => Session) {
      return {
        /** Answer the Question a Session's Agent waits on. The first wins. */
        answerQuestion: (id: string, questionId: string, answer: string) =>
          this.close(find(id), questionId, { answer }),
        /** Close the Question a Session's Agent waits on, with no answer. */
        dismissQuestion: (id: string, questionId: string) =>
          this.close(find(id), questionId, { unanswered: "dismissed" }),
        /** Ask the person a Question, for a tool its Agent waits on. */
        ask: (id: string, question: HostQuestion, signal?: AbortSignal) =>
          this.ask(find(id), question, signal),
      }
    },

    /** The Host is closing: no time limit runs out after it. */
    dispose() {
      for (const cancel of timers.values()) cancel()
      timers.clear()
    },
  }
}
