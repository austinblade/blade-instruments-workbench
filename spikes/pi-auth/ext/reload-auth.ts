/**
 * Spike stand-in for a command the adapter's extension could carry: re-read
 * models.json + auth.json in a *running* pi and recompute which models are
 * available, without restarting the process. RPC has no such command, but the
 * extension facade has `ctx.modelRegistry.refresh()`.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
	pi.registerCommand("workbench-reload-auth", {
		description: "Spike: refresh the model registry from auth.json",
		handler: async (_args, ctx) => {
			await ctx.modelRegistry.refresh({ allowNetwork: false });
			const providers = [...new Set(ctx.modelRegistry.getAvailable().map((m) => m.provider))];
			pi.appendEntry("workbench-auth", { availableProviders: providers });
			ctx.ui.notify(`workbench:auth ${JSON.stringify({ availableProviders: providers })}`, "info");
		},
	});
}
