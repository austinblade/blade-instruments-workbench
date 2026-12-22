import type { RuntimeSessionTools } from "@workbench/agent-runtime"
import type { Extensions } from "@workbench/extensions"

import {
  sessionArtifactsDir,
  type ExtensionBroadcaster,
} from "./extensions-api.ts"

export function extensionTools(
  extensions: Extensions,
  broadcaster: ExtensionBroadcaster,
  stateDir: string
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
