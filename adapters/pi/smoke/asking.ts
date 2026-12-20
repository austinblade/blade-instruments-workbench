import type {
  ExtensionAPI,
  ToolDefinition,
} from "@earendil-works/pi-coding-agent"

/*
 * A pi extension for the smoke alone: an `ask` tool that asks the person to
 * choose, through pi's select dialog, and gives the model what they chose.
 * It makes the real pi ask a Question the adapter has to carry. Its schema
 * is plain JSON Schema, which pi validates whatever built it.
 */
const parameters = {
  type: "object",
  properties: {
    title: { type: "string" },
    options: { type: "array", items: { type: "string" } },
  },
  required: ["title", "options"],
} as unknown as ToolDefinition["parameters"]

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "ask",
    label: "Ask",
    description: "Ask the person to choose one of `options`.",
    parameters,
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const { title, options } = params as { title: string; options: string[] }
      const chosen = await ctx.ui.select(title, options)
      return {
        content: [{ type: "text", text: chosen ?? "No answer" }],
        details: {},
      }
    },
  })
}
