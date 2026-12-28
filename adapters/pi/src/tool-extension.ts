import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import type { RuntimeTool, RuntimeToolResult } from "@workbench/agent-runtime"

export const REGISTER_TOOLS = "workbench-register-tools"
export const TOOL_CALL = "workbench:tool-call:"

type Schema = Parameters<ExtensionAPI["registerTool"]>[0]["parameters"]

/** The private RPC extension: register the Host's tools and return their results. */
export default function (pi: ExtensionAPI) {
  let registered = false
  pi.registerCommand(REGISTER_TOOLS, {
    description: "Register the Workbench's tools",
    async handler(args) {
      if (registered) throw new Error("Tools are already registered")
      registered = true
      const tools = JSON.parse(args) as RuntimeTool[]
      const active = pi.getActiveTools()
      for (const tool of tools) {
        pi.registerTool({
          name: tool.name,
          label: tool.label,
          description: tool.description,
          parameters: tool.parameters as Schema,
          async execute(_id, input, signal, _update, ctx) {
            const wire = await ctx.ui.input(
              TOOL_CALL + JSON.stringify({ name: tool.name, input }),
              undefined,
              { signal, ...(tool.limitedByHost ? {} : { timeout: 15_000 }) }
            )
            if (wire === undefined)
              throw new Error("The Workbench did not answer")
            const result = JSON.parse(wire) as RuntimeToolResult
            if (result.isError) throw new Error(result.text)
            return {
              content: [
                { type: "text", text: result.text },
                ...(result.images ?? []).map((image) => ({
                  type: "image" as const,
                  ...image,
                })),
              ],
              details: result.details,
            }
          },
        })
      }
      pi.setActiveTools([...active, ...tools.map((tool) => tool.name)])
    },
  })
}
