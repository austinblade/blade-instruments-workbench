import type { Event, ModelChoice } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import { agentForRuntime, modelsToTry } from "./named-agents.ts"
import { forRuntime, type Offering } from "./offering.ts"
import type {
  Agents,
  Clock,
  DefaultModelStore,
  SessionAgent,
  SessionSkill,
  ToolCatalog,
} from "./ports/index.ts"

type SessionTools = Awaited<ReturnType<ToolCatalog["forProject"]>>

/** The Agent Tools a Session receives, and whether it may delegate. */
export type SessionToolCatalog = {
  forProject(
    project: string,
    enabledIds?: readonly string[],
    canDelegate?: boolean
  ): Promise<SessionTools | undefined>
}

/** What opening a Session needs from the rest of the sessions context. */
export type OpeningNeeds = {
  agents: Agents
  defaults: DefaultModelStore
  clock: Clock
  offering: Offering
  tools: SessionToolCatalog
  add(id: string, project: string): Session
  record(session: Session, event: Event): void
  listen(session: Session): void
  /** Once the Session's folder is placed (placing.ts). */
  placed(id: string): Promise<void>
  notify(): void
  /** Whether a new Session compacts automatically (context-budget.ts). */
  compactsAutomatically(): boolean
}

/** How a Session opens: the Model chosen, its Named Agent, and who delegated. */
export type Open = {
  model?: ModelChoice
  agent?: SessionAgent
  /** A Subagent's: the Session that delegated to it, and its Delegation. */
  delegatedBy?: { sessionId: string; delegationId: string; order?: number }
}

/**
 * How a new Session's Agent opens: as `agent`, if a Named Agent, on
 * `model`; or else on the Agent's Model or the Default Model
 * (modelsToTry), or the Agent Runtime's own if they're gone. It is
 * offered `offered` and `sessionTools`.
 */
function openOn({ agents, defaults }: OpeningNeeds) {
  return async (
    project: string,
    model: ModelChoice | undefined,
    offered: readonly SessionSkill[],
    sessionTools?: SessionTools,
    agent?: SessionAgent
  ) => {
    const runtimeAgent = agentForRuntime(agent)
    const opening = {
      skills: forRuntime(offered),
      tools: sessionTools,
      ...(runtimeAgent && { agent: runtimeAgent }),
    }
    if (model) return agents.open(project, { ...opening, model })
    for (const choice of modelsToTry(agent, defaults.read()))
      try {
        return await agents.open(project, { ...opening, model: choice })
      } catch {
        // Its provider was signed out, or no longer offers it.
      }
    return agents.open(project, opening)
  }
}

/**
 * Open a Session whose Agent works in `project`, an absolute path, as
 * `open` says, and record that it opened. A Subagent isn't offered
 * Delegation.
 */
export function createOpening(needs: OpeningNeeds) {
  const { clock, offering, tools, record } = needs
  const on = openOn(needs)
  return async (project: string, { model, agent, delegatedBy }: Open = {}) => {
    const offered = await offering.forProject(project)
    const sessionTools = await tools.forProject(
      project,
      undefined,
      !delegatedBy
    )
    const opened = await on(project, model, offered, sessionTools, agent)
    const session = needs.add(opened.id, project)
    offering.keep(session, offered)
    record(session, {
      type: "opened",
      project,
      ...(agent && { agent: agent.name }),
      ...(delegatedBy && { delegatedBy }),
      at: clock.now(),
      ...(sessionTools && { enabledExtensions: sessionTools.enabledIds }),
    })
    if (opened.model)
      record(session, { type: "model_chosen", model: opened.model })
    if (!needs.compactsAutomatically())
      record(session, { type: "compacts_automatically", on: false })
    needs.listen(session)
    await needs.placed(session.id)
    needs.notify()
    return session
  }
}
