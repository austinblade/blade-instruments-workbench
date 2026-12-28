import type { RuntimeSessionTools } from "@workbench/agent-runtime"
import type { Extensions } from "@workbench/extensions"

import {
  extensionDataDir,
  sessionArtifactsDir,
  type ExtensionBroadcaster,
} from "./extensions-api.ts"
import { withinLimit } from "./tool-limit.ts"

/**
 * The Agent Tools of a Project's Enabled Extensions, as a Session gets
 * them. `runOf` names the Run a Session's Agent is in, the same for every
 * Tool Call of that Run.
 */
export function extensionTools(
  extensions: Extensions,
  broadcaster: ExtensionBroadcaster,
  stateDir: string,
  runOf: (sessionId: string) => string
) {
  return {
    async forProject(project: string, enabled?: readonly string[]) {
      const offer = await extensions.toolsFor(project, enabled)
      const call: RuntimeSessionTools["call"] = async (
        sessionId,
        name,
        input,
        signal
      ) => {
        const owner = extensions.ownerOfTool(name)
        if (!owner || !offer.tools.some((tool) => tool.name === name))
          return { text: "Tool not offered to this Session", isError: true }
        const call = {
          sessionId,
          project,
          projectPath: project,
          artifactsDir: sessionArtifactsDir(stateDir, sessionId),
          dataDir: extensionDataDir(stateDir, owner),
          settings: await extensions.settingsFor(project, owner),
          runId: runOf(sessionId),
          toolName: name,
          input,
        }
        const host = broadcaster.hostContextFor(owner)
        const limit = extensions.timeLimitOf(name)
        if (!limit) return extensions.callTool(call, host, signal)
        return withinLimit(limit, signal, (within, paused) =>
          extensions.callTool(
            call,
            { ...host, ask: (...asked) => paused(() => host.ask(...asked)) },
            within
          )
        )
      }
      const tools = offer.tools.map(({ timeLimit, ...tool }) => ({
        ...tool,
        ...(timeLimit ? { limitedByHost: true } : {}),
      }))
      return { ...offer, tools, call }
    },
  }
}
