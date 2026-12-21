import type { Event, ModelChoice } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import type { Agents } from "./ports/index.ts"
import { CannotResume } from "./errors.ts"

/** What waking a Session needs from the rest of the sessions context. */
export type WakingNeeds = {
  agents: Agents
  /** Hear the Session's Agent from now on. */
  listen(session: Session): void
  record(session: Session, event: Event): void
}

/**
 * Sessions asleep: kept by an earlier Host, their Agents not resumed yet
 * (adr/0010). Each wakes the first time it is used, once however many ask.
 */
export function createWaking({ agents, listen, record }: WakingNeeds) {
  const asleep = new Set<string>()
  const waking = new Map<string, Promise<void>>()

  const resume = async (session: Session) => {
    try {
      const model = session.model ?? undefined
      const resumed = await agents.resume(session.id, session.project, model)
      listen(session)
      asleep.delete(session.id)
      if (resumed.model && !sameChoice(resumed.model, session.model))
        record(session, { type: "model_chosen", model: resumed.model })
    } catch (error) {
      throw new CannotResume(error)
    } finally {
      waking.delete(session.id)
    }
  }

  return {
    /** A Session sleeps until it is next used. */
    sleep(id: string) {
      asleep.add(id)
    },

    /** Its Agent, resumed if it is asleep, on what the Session runs on. */
    awake(session: Session) {
      if (!asleep.has(session.id)) return
      let resuming = waking.get(session.id)
      if (!resuming) {
        resuming = resume(session)
        waking.set(session.id, resuming)
      }
      return resuming
    },

    /** A Session left the Host: it neither sleeps nor wakes. */
    forget(id: string) {
      asleep.delete(id)
      waking.delete(id)
    },
  }
}

const sameChoice = (a: ModelChoice, b: ModelChoice | null) =>
  !!b &&
  a.providerId === b.providerId &&
  a.modelId === b.modelId &&
  a.thinking === b.thinking
