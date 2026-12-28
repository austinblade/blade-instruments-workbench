import type { RuntimeSessionTools } from "@workbench/agent-runtime"
import type { Extensions } from "@workbench/extensions"

import {
  extensionDataDir,
  sessionArtifactsDir,
  type ExtensionBroadcaster,
} from "./extensions-api.ts"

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
        input
      ) => {
        const owner = extensions.ownerOfTool(name)
        if (!owner || !offer.tools.some((tool) => tool.name === name))
          return { text: "Tool not offered to this Session", isError: true }
        return extensions.callTool(
          {
            sessionId,
            project,
            projectPath: project,
            artifactsDir: sessionArtifactsDir(stateDir, sessionId),
            dataDir: extensionDataDir(stateDir, owner),
            settings: await extensions.settingsFor(project, owner),
            runId: runOf(sessionId),
            toolName: name,
            input,
          },
          broadcaster.hostContextFor(owner)
        )
      }
      return { ...offer, call }
    },
  }
}
