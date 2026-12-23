import type { ModelChoice } from "@workbench/host-api"

import { agentForRuntime, modelsToTry } from "./named-agents.ts"
import { forRuntime } from "./offering.ts"
import type {
  Agents,
  DefaultModelStore,
  SessionAgent,
  SessionSkill,
  ToolCatalog,
} from "./ports/index.ts"

type SessionTools = Awaited<ReturnType<ToolCatalog["forProject"]>>

/**
 * How a new Session's Agent opens: as `agent`, if a Named Agent, on
 * `model`; or else on the Agent's Model or the Default Model
 * (modelsToTry), or the Agent Runtime's own if they're gone. It is
 * offered `offered` and `sessionTools`.
 */
export function createOpening(agents: Agents, defaults: DefaultModelStore) {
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
