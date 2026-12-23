import type { Event, ModelChoice } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import { agentForRuntime, type NamedAgents } from "./named-agents.ts"
import { forRuntime, type Offering } from "./offering.ts"
import type { SessionToolCatalog } from "./opening.ts"
import type { Agents } from "./ports/index.ts"
import { CannotResume } from "./errors.ts"

/** What waking a Session needs from the rest of the sessions context. */
export type WakingNeeds = {
  agents: Agents
  /** Hear the Session's Agent from now on. */
  listen(session: Session): void
  record(session: Session, event: Event): void
  /** The Skills each Session offers, taken again as its Agent resumes. */
  offering: Offering
  /** The Named Agent each Session is, read again as its Agent resumes. */
  named: NamedAgents
  /** The Agent Tools a Session receives when its Agent resumes. */
  tools: SessionToolCatalog
}

/**
 * Sessions asleep: kept by an earlier Host, their Agents not resumed yet
 * (adr/0010). Each wakes the first time it is used, once however many ask.
 */
export function createWaking({
  agents,
  listen,
  record,
  offering,
  named,
  tools,
}: WakingNeeds) {
  const asleep = new Set<string>()
  const waking = new Map<string, Promise<void>>()

  const resume = async (session: Session) => {
    try {
      const model = session.model ?? undefined
      const offered = await offering.forProject(session.project)
      const sessionTools = await tools.forProject(
        session.project,
        session.enabledExtensions,
        !session.delegatedBy
      )
      const agent = agentForRuntime(
        await named.of(session.project, session.agent)
      )
      const resumed = await agents.resume(session.id, session.project, {
        model,
        skills: forRuntime(offered),
        tools: sessionTools,
        ...(agent && { agent }),
      })
      offering.keep(session, offered)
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
