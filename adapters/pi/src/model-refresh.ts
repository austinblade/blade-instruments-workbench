import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

export const REFRESH_COMMAND = "workbench-refresh-models"
export const REFRESHED_ENTRY = "workbench-models-refreshed"
export const RELOAD_COMMAND = "workbench-reload-settings"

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
  // Private command: RPC has no operation for reading the settings again,
  // which a changed Context Budget needs (compaction.ts).
  pi.registerCommand(RELOAD_COMMAND, {
    description: "Read the Workbench's private settings again",
    async handler(_args, ctx) {
      await ctx.reload()
    },
  })
}
