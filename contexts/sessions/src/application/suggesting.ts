import type { Event } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import type { Agents, SuggestingStore } from "./ports/index.ts"

/** What suggesting needs from the rest of the sessions context. */
export type SuggestingNeeds = {
  agents: Agents
  setting: SuggestingStore
  /** Whether `session` is still one of the Host's. */
  kept(session: Session): boolean
  record(session: Session, event: Event): void
}

/** How many Runs a Session's Prompts have started. */
const promptsIn = (session: Session) =>
  session.history.filter((event) => event.type === "prompted").length

/**
 * Suggested Prompts: once a person's Run settles of its own accord, with
 * nothing waiting to start the next, the Agent guesses their next Prompt,
 * if Suggest a next Prompt is on. A guess is Progress, passed on and never
 * kept; one that comes after the next Prompt was sent is dropped. A guess
 * that fails is no guess: it is never worth an error.
 */
export function createSuggesting({
  agents,
  setting,
  kept,
  record,
}: SuggestingNeeds) {
  return {
    /** `session`'s Run settled, as `settled` says. */
    settled(
      session: Session,
      {
        stopped,
        interrupted,
        outOfTime,
      }: Extract<Event, { type: "run_settled" }>
    ) {
      if (stopped || interrupted || outOfTime) return
      // A Subagent's next Prompt is its parent's Agent's, not a person's.
      if (session.delegatedBy || session.waiting.length) return
      if (!setting.read()) return
      const asked = promptsIn(session)
      agents.suggest(session.id).then(
        (text) => {
          const current =
            kept(session) &&
            promptsIn(session) === asked &&
            session.status === "idle"
          if (text?.trim() && current)
            record(session, { type: "prompt_suggested", text: text.trim() })
        },
        () => {}
      )
    },

    /** Suggest a next Prompt, as the sessions context offers it. */
    setting: {
      /** Whether a Run that settles asks its Agent for a Suggested Prompt. */
      suggesting: () => setting.read(),
      /** Turn it on or off. Open Sessions follow at once. */
      setSuggesting: (on: boolean) => setting.save(on),
    },
  }
}
