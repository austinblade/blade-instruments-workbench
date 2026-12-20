#!/usr/bin/env node
// Spike: sign in to a *private* pi from host code, with a UI-neutral bridge.
//
//   node signin.mjs
//
// There is no login command in pi's RPC protocol. The SDK has one:
// `ModelRuntime.login(providerId, "api_key" | "oauth", interaction)`, where
// `interaction` is { prompt(AuthPrompt): Promise<string>, notify(AuthEvent) }.
// This script runs it in a child ("auth runner", the shape driver used) that
// speaks JSONL on stdio, so a Host could forward each prompt/notify to the
// Workbench and send the answer back. The answer here is a FAKE key — no real
// sign-in happens and no real credential is read.
//
// Then it checks the credential is visible to the pinned pi in RPC mode, using
// the same private agent dir.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const FAKE_KEY = "sk-ant-spike-FAKE-not-a-real-key";

// ---------------------------------------------------------------- child side
if (process.argv[2] === "--runner") {
	const { ModelRuntime } = await import("@earendil-works/pi-coding-agent");
	const agentDir = process.env.PI_CODING_AGENT_DIR;
	const out = (rec) => process.stdout.write(JSON.stringify(rec) + "\n");
	// LF-split stdin for answers.
	const waiting = new Map();
	let buf = "";
	process.stdin.on("data", (d) => {
		buf += d;
		let i;
		while ((i = buf.indexOf("\n")) !== -1) {
			const rec = JSON.parse(buf.slice(0, i));
			buf = buf.slice(i + 1);
			waiting.get(rec.id)?.(rec);
			waiting.delete(rec.id);
		}
	});
	let n = 0;
	const interaction = {
		prompt: (p) =>
			new Promise((resolve, reject) => {
				const id = `auth-${++n}`;
				const { signal, ...rest } = p;
				waiting.set(id, (r) => (r.cancelled ? reject(new Error("cancelled")) : resolve(r.value)));
				out({ type: "auth_prompt", id, prompt: rest });
			}),
		notify: (event) => out({ type: "auth_event", event }),
	};

	const runtime = await ModelRuntime.create({
		authPath: join(agentDir, "auth.json"),
		modelsPath: join(agentDir, "models.json"),
		allowModelNetwork: false,
	});
	// What a sign-in page would list: every provider and the methods it offers.
	const providers = runtime.getProviders().map((p) => ({
		id: p.id,
		name: p.name,
		apiKey: p.auth.apiKey ? { name: p.auth.apiKey.name, interactive: !!p.auth.apiKey.login } : null,
		oauth: p.auth.oauth ? { name: p.auth.oauth.name, label: p.auth.oauth.loginLabel ?? null, subscription: !!p.auth.oauth.isSubscription } : null,
	}));
	out({ type: "providers", count: providers.length, providers });
	out({ type: "status_before", anthropic: runtime.getProviderAuthStatus("anthropic") });
	const cred = await runtime.login("anthropic", "api_key", interaction, { agentName: "blade-instruments-workbench" });
	await runtime.settleCredentialWrites();
	out({
		type: "done",
		credentialType: cred.type,
		credentials: await runtime.listCredentials(),
		anthropic: runtime.getProviderAuthStatus("anthropic"),
	});
	process.exit(0);
}

// ---------------------------------------------------------------- host side
const stateRoot = join(here, ".state");
mkdirSync(stateRoot, { recursive: true });
const agentDir = mkdtempSync(join(stateRoot, "signin-agent-"));
const env = {
	PATH: process.env.PATH,
	HOME: process.env.HOME,
	PI_CODING_AGENT_DIR: agentDir,
	PI_OFFLINE: "1",
	SPIKE_TRACE_ALLOW: [here.replace(/\/$/, ""), agentDir].join(":"),
};
const trace = ["--import", join(here, "trace-fs.mjs")];

function run(args, { onRecord, input } = {}) {
	return new Promise((resolve) => {
		const child = spawn(process.execPath, [...trace, ...args], { cwd: agentDir, env, stdio: ["pipe", "pipe", "pipe"] });
		let out = Buffer.alloc(0);
		let err = "";
		const records = [];
		child.stdout.on("data", (c) => {
			out = Buffer.concat([out, c]);
			let i;
			while ((i = out.indexOf(0x0a)) !== -1) {
				const line = out.subarray(0, i).toString("utf8");
				out = out.subarray(i + 1);
				let rec;
				try {
					rec = JSON.parse(line);
				} catch {
					rec = { raw: line };
				}
				records.push(rec);
				onRecord?.(rec, (r) => child.stdin.write(JSON.stringify(r) + "\n"));
			}
		});
		child.stderr.on("data", (d) => (err += d));
		if (input) for (const r of input) child.stdin.write(JSON.stringify(r) + "\n");
		if (!onRecord) child.stdin.end();
		child.on("exit", (code) => {
			if (out.length) records.push({ raw: out.toString("utf8") });
			child.stdin.destroy();
			resolve({ code, records, stderr: err.split("\n").filter(Boolean) });
		});
	});
}

const report = {};
const rpcEntry = fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent/rpc-entry"));
const rpcArgs = [rpcEntry, "--agent-dir", agentDir, "--no-session", "--no-context-files", "--no-approve", "--offline"];

// 0. A Session already running before sign-in: does it see the new credential?
const live = (() => {
	const answers = new Map();
	let n = 0;
	let buf = Buffer.alloc(0);
	const child = spawn(process.execPath, [...trace, ...rpcArgs], { cwd: agentDir, env, stdio: ["pipe", "pipe", "ignore"] });
	child.stdout.on("data", (c) => {
		buf = Buffer.concat([buf, c]);
		let i;
		while ((i = buf.indexOf(0x0a)) !== -1) {
			const rec = JSON.parse(buf.subarray(0, i).toString("utf8"));
			buf = buf.subarray(i + 1);
			if (rec.type === "response" && answers.has(rec.id)) answers.get(rec.id)(rec), answers.delete(rec.id);
		}
	});
	const request = (cmd) => new Promise((r) => { const id = `l${++n}`; answers.set(id, r); child.stdin.write(JSON.stringify({ ...cmd, id }) + "\n"); });
	const providers = async () => [...new Set(((await request({ type: "get_available_models" })).data?.models ?? []).map((m) => m.provider))];
	return { child, request, providers };
})();
report.liveSession = { before: await live.providers() };

// 1. Sign in through the SDK, in a runner child, answering its prompt the way a UI would.
const signin = await run([fileURLToPath(import.meta.url), "--runner"], {
	onRecord: (rec, reply) => {
		if (rec.type === "auth_prompt") reply({ id: rec.id, value: FAKE_KEY });
	},
});
report.signin = {
	exit: signin.code,
	providerCount: signin.records.find((r) => r.type === "providers")?.count,
	providerSample: signin.records.find((r) => r.type === "providers")?.providers.filter((p) => ["anthropic", "openai", "openai-codex", "github-copilot"].includes(p.id)),
	transcript: signin.records.filter((r) => r.type !== "providers"),
	stderr: signin.stderr,
};
// The private auth.json now holds it (our own fake key, so reading it is fine).
report.privateAuthJsonKeys = Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(agentDir, "auth.json"), "utf8"))).map(([k, v]) => [k, v.type]));

await new Promise((r) => setTimeout(r, 500));
report.liveSession.afterSignin = await live.providers();
report.liveSession.stateModelAfterSignin = (await live.request({ type: "get_state" })).data?.model?.provider ?? null;
const setModel = await live.request({ type: "set_model", provider: "anthropic", modelId: "claude-opus-5-5" });
report.liveSession.setModelAfterSignin = setModel.success ? "ok" : setModel.error;
live.child.stdin.end();

// 2. The pinned CLI agrees, from the private dir: `pi auth check`.
const pkgDist = dirname(dirname(fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent/rpc-entry"))));
const cli = join(pkgDist, "bundle", "cli.js");
const check = await run([cli, "--agent-dir", agentDir, "auth", "check", "--provider", "anthropic", "--json", "--no-refresh"]);
report.authCheck = { exit: check.code, out: check.records, stderr: check.stderr };

// 3. And a new RPC child sees the provider as available.
const rpc = await run(rpcArgs, {
	input: [{ id: "m", type: "get_available_models" }, { id: "s", type: "get_state" }],
});
const models = rpc.records.find((r) => r.id === "m")?.data?.models ?? [];
const state = rpc.records.find((r) => r.id === "s")?.data;
report.rpc = {
	exit: rpc.code,
	availableProviders: [...new Set(models.map((m) => m.provider))],
	availableModelCount: models.length,
	defaultModel: state?.model ? `${state.model.provider}/${state.model.id}` : null,
	stderr: rpc.stderr,
};

console.log(JSON.stringify(report, null, 2));
if (!process.argv.includes("--keep")) rmSync(agentDir, { recursive: true, force: true });
