import type { RuntimeAgent } from "@workbench/agent-runtime"
import type { ModelChoice } from "@workbench/host-api"

import { NoSuchAgent } from "./errors.ts"
import type { AgentCatalog, SessionAgent } from "./ports/index.ts"

/** A Thinking Level for an Agent that names a Model and no Level. */
const THINKING = "medium"

/**
 * The Named Agents a Session can be (contexts/projects, Named Agent): its
 * Project's and the Host's, read again each time a Session's Agent starts,
 * so an edited AGENT.md applies from the next start.
 */
export function createNamedAgents(catalog: AgentCatalog) {
  const find = async (project: string, name: string) =>
    (await catalog.forProject(project)).find((agent) => agent.name === name)

  return {
    /**
     * The Named Agent `name` a person starts a Session in `project` as, or
     * none for the Default Agent. Refuses one that isn't offered to start.
     */
    async toStart(project: string, name?: string) {
      if (!name) return undefined
      const agent = await find(project, name)
      if (!agent || agent.offered === "delegate") throw new NoSuchAgent(name)
      return agent
    },

    /** The Named Agents a Session's Agent in `project` can delegate to. */
    async toDelegate(project: string) {
      return (await catalog.forProject(project)).filter(
        (agent) => agent.offered !== "start"
      )
    },

    /**
     * The Named Agent a Session already is, as it reads now. One whose
     * AGENT.md has gone runs on as the Default Agent, keeping its name.
     */
    async of(project: string, name?: string) {
      return name ? find(project, name) : undefined
    },
  }
}

export type NamedAgents = ReturnType<typeof createNamedAgents>

/** What the Agent Runtime is given of a Named Agent. */
export function agentForRuntime(
  agent?: SessionAgent
): RuntimeAgent | undefined {
  if (!agent) return undefined
  const { name, instructions, tools } = agent
  return { name, instructions, ...(tools && { tools }) }
}

/**
 * The Models to try a new Session on when no one chose one, best first:
 * the Named Agent's, at its Thinking Level; then the Default Model, at the
 * Agent's Thinking Level if it says one.
 */
export function modelsToTry(
  agent: SessionAgent | undefined,
  preferred: ModelChoice | null | undefined
): ModelChoice[] {
  const thinking = agent?.thinking
  const own = agent?.model && {
    ...agent.model,
    thinking: thinking ?? preferred?.thinking ?? THINKING,
  }
  const fallback = preferred && { ...preferred, ...(thinking && { thinking }) }
  return [own, fallback].filter((m): m is ModelChoice => !!m)
}
