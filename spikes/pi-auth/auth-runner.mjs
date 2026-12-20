#!/usr/bin/env node
// Spike auth-runner: a child that owns one ModelRuntime on the private agent
// dir and speaks JSONL on stdio. This is the shape the pi adapter would run.
//
//   host -> runner  {id, type:"providers"}                 list, no secrets
//                   {id, type:"login", provider, method}   method: "api_key" | "oauth"
//                   {id, type:"logout", provider}
//                   {type:"answer", promptId, value}       reply to a prompt
//                   {type:"cancel_prompt", promptId}       user closed the dialog
//                   {type:"cancel", id}                    abort a login
//   runner -> host  {type:"ready", ms}
//                   {type:"prompt", id, promptId, prompt}  text|secret|select|manual_code
//                   {type:"prompt_closed", promptId}       pi withdrew it (e.g. browser callback won)
//                   {type:"event", id, event}              info|auth_url|device_code|progress
//                   {type:"result", id, ok, data | error}
//
// It needs PI_CODING_AGENT_DIR set and never prints a secret: login results are
// reduced to {type}, providers to ids/labels/status.
import { join } from "node:path";

const t0 = performance.now();
const { ModelRuntime } = await import("@earendil-works/pi-coding-agent");
const agentDir = process.env.PI_CODING_AGENT_DIR;
if (!agentDir) throw new Error("PI_CODING_AGENT_DIR is required");
const out = (rec) => process.stdout.write(JSON.stringify(rec) + "\n");

const runtime = await ModelRuntime.create({
	authPath: join(agentDir, "auth.json"),
	modelsPath: join(agentDir, "models.json"),
	modelsStorePath: join(agentDir, "models-store.json"),
	allowModelNetwork: false,
});

const prompts = new Map(); // promptId -> {resolve, reject}
const logins = new Map(); // request id -> AbortController
let promptSeq = 0;

function interactionFor(id, controller) {
	return {
		signal: controller.signal,
		prompt(p) {
			const { signal, ...prompt } = p;
			const promptId = `p${++promptSeq}`;
			return new Promise((resolve, reject) => {
				prompts.set(promptId, { resolve, reject });
				signal?.addEventListener("abort", () => {
					if (prompts.delete(promptId)) {
						out({ type: "prompt_closed", promptId });
						reject(new Error("prompt withdrawn"));
					}
				}, { once: true });
				out({ type: "prompt", id, promptId, prompt });
			});
		},
		notify: (event) => out({ type: "event", id, event }),
	};
}

function providers() {
	return runtime.getProviders().map((p) => {
		const status = runtime.getProviderAuthStatus(p.id);
		return {
			id: p.id,
			name: p.name,
			apiKey: p.auth.apiKey ? { name: p.auth.apiKey.name, interactive: typeof p.auth.apiKey.login === "function" } : null,
			oauth: p.auth.oauth ? { name: p.auth.oauth.name, label: p.auth.oauth.loginLabel ?? null, subscription: !!p.auth.oauth.isSubscription } : null,
			status, // {configured, source?, ...} — no secret
		};
	});
}

async function handle(msg) {
	switch (msg.type) {
		case "providers":
			return { providers: providers(), credentials: await runtime.listCredentials() };
		case "login": {
			const controller = new AbortController();
			logins.set(msg.id, controller);
			try {
				const cred = await runtime.login(msg.provider, msg.method, interactionFor(msg.id, controller), { agentName: "blade-instruments-workbench" });
				await runtime.settleCredentialWrites();
				return { credentialType: cred.type, status: runtime.getProviderAuthStatus(msg.provider) };
			} finally {
				logins.delete(msg.id);
			}
		}
		case "logout":
			await runtime.logout(msg.provider);
			await runtime.settleCredentialWrites();
			return { status: runtime.getProviderAuthStatus(msg.provider) };
		default:
			throw new Error(`unknown request ${msg.type}`);
	}
}

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => {
	buf += d;
	let i;
	while ((i = buf.indexOf("\n")) !== -1) {
		const line = buf.slice(0, i);
		buf = buf.slice(i + 1);
		if (!line.trim()) continue;
		const msg = JSON.parse(line);
		if (msg.type === "answer" || msg.type === "cancel_prompt") {
			const p = prompts.get(msg.promptId);
			prompts.delete(msg.promptId);
			if (msg.type === "answer") p?.resolve(msg.value);
			else p?.reject(new Error("Login cancelled"));
			continue;
		}
		if (msg.type === "cancel") {
			logins.get(msg.id)?.abort(new Error("Login cancelled"));
			continue;
		}
		handle(msg).then(
			(data) => out({ type: "result", id: msg.id, ok: true, data }),
			(err) => out({ type: "result", id: msg.id, ok: false, error: { name: err?.name, message: err?.message, cause: err?.cause?.message } }),
		);
	}
});
process.stdin.on("end", async () => {
	await runtime.settleCredentialWrites();
	process.exit(0);
});
out({ type: "ready", ms: Math.round(performance.now() - t0) });
