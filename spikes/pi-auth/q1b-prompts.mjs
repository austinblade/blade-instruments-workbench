#!/usr/bin/env node
// Q1 addendum: the prompt shapes of multi-field API-key logins (no network:
// fake-net blocks everything). Answers every text/secret with a fake value and
// every select with its first option.
import { privateDirs, startRunner, piAgentTouches, killAll, save, sleep } from "./lib.mjs";

const report = {};
for (const provider of ["amazon-bedrock", "cloudflare-ai-gateway", "google-vertex", "openai"]) {
	const dirs = privateDirs("prompts");
	const runner = startRunner(dirs);
	await runner.waitFor((r) => r.type === "ready", 20000);
	const { id, result } = runner.request({ type: "login", provider, method: "api_key" }, 20000);
	const seen = new Set();
	let n = 0;
	const pump = setInterval(() => {
		for (const r of runner.records) {
			if (seen.has(r) || r.type !== "prompt") continue;
			seen.add(r);
			if (++n > 8) return runner.send({ type: "cancel", id });
			const v = r.prompt.type === "select" ? r.prompt.options[0].id : "FAKE-VALUE";
			runner.send({ type: "answer", promptId: r.promptId, value: v });
		}
	}, 20);
	const res = await result.catch((e) => ({ timeout: e.message }));
	clearInterval(pump);
	report[provider] = {
		steps: runner.records.filter((r) => r.type === "prompt" || r.type === "event" || r.type === "prompt_closed").map((r) => (r.type === "prompt" ? { prompt: r.prompt.type, message: r.prompt.message, options: r.prompt.options?.map((o) => o.id) } : r.type === "event" ? { event: r.event.type, message: r.event.message } : { closed: r.promptId })),
		result: res.ok ? { ok: true, data: res.data } : { ok: false, error: res.error?.message?.slice(0, 200) ?? res.timeout },
		piAgentTouches: piAgentTouches(runner),
	};
	runner.child.stdin.end();
	await runner.exit;
}
await killAll();
save("q1b-prompts.json", report);
console.log(JSON.stringify(report, null, 2));
