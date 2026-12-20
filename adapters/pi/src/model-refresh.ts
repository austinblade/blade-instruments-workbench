import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

export const REFRESH_COMMAND = "workbench-refresh-models"
export const REFRESHED_ENTRY = "workbench-models-refreshed"

/** Private command: RPC has no operation for refreshing the model snapshot. */
export default function (pi: ExtensionAPI) {
  pi.registerCommand(REFRESH_COMMAND, {
    description:
      "Refresh available models from the Workbench's private configuration",
    async handler(_args, ctx) {
      const result = await ctx.modelRegistry.refresh({ allowNetwork: false })
      if (result.aborted || result.errors.size)
        throw new Error("Model registry did not refresh cleanly")
      pi.appendEntry(REFRESHED_ENTRY)
    },
  })
}
