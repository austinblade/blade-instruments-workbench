import { expect } from "vitest"

import type { AgentEvent, AgentRuntime } from "./port.ts"

/*
 * What the Contract Suite (contract.ts) takes from each Adapter, and how it
 * reads what a Session's Agent does.
 */

export type ContractHarness = {
  runtime: AgentRuntime
  /** A folder the Agent may work in. */
  directory: string
  /** The Agent answers the next Prompt with `text`, and settles. */
  willReply(text: string): void
  /** The Agent thinks `thought` about the next Prompt, then replies `text`. */
  willThink(thought: string, text: string): void
  /**
   * The Agent's next Run doesn't settle until it is stopped, or until
   * `finishTurn`.
   */
  willKeepWorking(): void
  /**
   * The working Agent ends its current turn: it reads the steer waiting,
   * if there is one, answers it with `text`, and settles.
   */
  finishTurn(text: string): void
  /**
   * The Agent asks the next Prompt a Question: to choose one of `choices`
   * for `title`. Answered, it replies with what it was told (the answer,
   * or "No answer") and settles.
   */
  willAsk(title: string, choices: string[]): void
  /**
   * The Agent's next guess at the person's next Prompt: `text`, or none
   * to make if null.
   */
  willGuess(text: string | null): void
  /** The Agent's next Title for a Session: `title`, or none if null. */
  willTitle(title: string | null): void
  /**
   * A Model Provider it can sign in to with an API key and through the
   * browser, and a key it takes for it. Nothing is signed in to at first.
   */
  provider: string
  apiKey: string
  /**
   * The runtime closes, and a new one starts over the same state, as when
   * the Host restarts. `runtime` is the new one from then on.
   */
  restarted(): Promise<AgentRuntime>
  /** The SKILL.md of each Skill a Session's Agent is offered, in order. */
  offered(sessionId: string): string[]
  /**
   * What each Prompt asked of the Agent, in order: the Skill it is to
   * follow, if it named one, and the text it reads.
   */
  read(): { skill?: string; text: string }[]
  /**
   * The hosts a Session's Agent's process was last started to reach, as
   * its Process Start named them, for an Adapter whose Agent is one.
   */
  startedReaching?(sessionId: string): string[]
  dispose?(): Promise<void>
}

/** Every Event a Session streams until its Run settles. */
export function untilSettled(runtime: AgentRuntime, sessionId: string) {
  const events: AgentEvent[] = []
  const settled = new Promise<AgentEvent[]>((done) => {
    const stop = runtime.events(sessionId, (event) => {
      events.push(event)
      if (event.type === "run_settled") {
        stop()
        done(events)
      }
    })
  })
  return { events, settled }
}

/** The Question the Agent asks, once it asks it. */
export async function asked(events: AgentEvent[]) {
  await expect
    .poll(() => events.some((e) => e.type === "question_asked"))
    .toBe(true)
  const event = events.find((e) => e.type === "question_asked")!
  return (event as Extract<AgentEvent, { type: "question_asked" }>).question
}

export const messageIds = (events: AgentEvent[]) =>
  events.flatMap((e) => (e.type === "message_text" ? [e.messageId] : []))

export const thoughtOf = (events: AgentEvent[]) =>
  events.flatMap((e) => (e.type === "thinking_text" ? [e.text] : [])).join("")

export const textOf = (events: AgentEvent[]) =>
  events.flatMap((e) => (e.type === "message_text" ? [e.text] : [])).join("")
