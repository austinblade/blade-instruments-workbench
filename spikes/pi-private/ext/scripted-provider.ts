/**
 * Spike-only: a fake, offline model so a tool call can be observed without a
 * real provider or credentials. Turn 1 calls `aside_open`; once a tool result
 * is in context it answers with text.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default function (pi: ExtensionAPI) {
	pi.registerProvider("spike", {
		name: "Spike (scripted)",
		baseUrl: "http://127.0.0.1:9",
		apiKey: "not-a-secret",
		api: "spike-scripted" as never,
		models: [
			{
				id: "scripted",
				name: "Scripted",
				reasoning: false,
				input: ["text"],
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
				contextWindow: 100000,
				maxTokens: 1000,
			},
		],
		streamSimple(model, context) {
			const stream = createAssistantMessageEventStream();
			const sawResult = context.messages.some((m: { role: string }) => m.role === "toolResult");
			const message = {
				role: "assistant" as const,
				content: [] as any[],
				api: model.api,
				provider: model.provider,
				model: model.id,
				usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
				stopReason: "pending" as any,
				timestamp: Date.now(),
			};
			queueMicrotask(() => {
				stream.push({ type: "start", partial: message });
				if (!sawResult) {
					const call = { type: "toolCall" as const, id: "call_1", name: "aside_open", arguments: { title: "Spike" } };
					message.content.push(call);
					stream.push({ type: "toolcall_start", contentIndex: 0, partial: message });
					stream.push({ type: "toolcall_end", contentIndex: 0, toolCall: call, partial: message });
					message.stopReason = "toolUse";
					stream.push({ type: "done", reason: "toolUse", message });
				} else {
					const text = { type: "text" as const, text: "Aside is open." };
					message.content.push(text);
					stream.push({ type: "text_start", contentIndex: 0, partial: message });
					stream.push({ type: "text_delta", contentIndex: 0, delta: text.text, partial: message });
					stream.push({ type: "text_end", contentIndex: 0, content: text.text, partial: message });
					message.stopReason = "stop";
					stream.push({ type: "done", reason: "stop", message });
				}
				stream.end();
			});
			return stream;
		},
	});
}
