/**
 * The spike's stand-in for the extension `adapters/pi` would supply.
 *
 * One tool, `aside_open`, that "talks back" to the host only over the RPC
 * stream: the tool result itself (tool_execution_* events), plus three
 * side channels an extension has inside pi --mode rpc —
 *   - ctx.ui.notify / setStatus  -> `extension_ui_request` (fire-and-forget)
 *   - ctx.ui.select              -> `extension_ui_request` + host's `extension_ui_response`
 *   - pi.sendMessage(custom)     -> message_start/message_end with role "custom"
 *   - pi.appendEntry             -> persisted only (probe whether it surfaces)
 * No env vars, no HTTP, no files.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

export default function (pi: ExtensionAPI) {
	pi.registerTool({
		name: "aside_open",
		label: "Open aside",
		description: "Open an aside (a side panel) in the workbench showing the given title.",
		parameters: Type.Object({
			title: Type.String({ description: "Title of the aside" }),
		}),
		async execute(toolCallId, params, _signal, onUpdate, ctx) {
			onUpdate?.({ content: [{ type: "text", text: "opening…" }], details: { phase: "opening" } });
			ctx.ui.notify(`workbench:aside_open ${JSON.stringify({ toolCallId, title: params.title })}`, "info");
			ctx.ui.setStatus("workbench", `aside: ${params.title}`);
			const choice = await ctx.ui.select("Where should the aside open?", ["left", "right"]);
			return {
				content: [{ type: "text", text: `Opened aside "${params.title}" on the ${choice ?? "default"} side.` }],
				details: { aside: { title: params.title, side: choice ?? null } },
			};
		},
	});

	// Model-less proof of registration: report the active tools over the stream,
	// once at session start and on demand.
	const reportTools = (ctx: { ui: { notify(m: string, t?: "info" | "warning" | "error"): void } }) =>
		ctx.ui.notify(`workbench:tools ${JSON.stringify(pi.getActiveTools())}`, "info");
	pi.on("session_start", async (_event, ctx) => reportTools(ctx));
	pi.registerCommand("workbench-tools", {
		description: "Spike: report the active tools",
		handler: async (_args, ctx) => reportTools(ctx),
	});

	// A command, so a host can ask the extension to speak without a model.
	pi.registerCommand("workbench-ping", {
		description: "Spike: emit every back-channel an extension has over RPC",
		handler: async (args, ctx) => {
			ctx.ui.notify(`workbench:ping ${args}`, "info");
			ctx.ui.setWidget("workbench", ["workbench widget line"]);
			pi.sendMessage({ customType: "workbench", content: `ping ${args}`, display: false, details: { kind: "ping", args } });
			pi.appendEntry("workbench-state", { kind: "ping", args });
		},
	});
}
