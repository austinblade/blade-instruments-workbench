#!/usr/bin/env node
// Q1 + Q2: drive ModelRuntime.login() through the auth-runner for an API key, a
// browser OAuth provider (Anthropic, both its methods) and a device-code
// provider (GitHub Copilot), against the fake server. Then look at auth.json.
import { readFileSync, statSync, watch } from "node:fs";
import { join } from "node:path";
import { privateDirs, startRunner, piAgentTouches, foreignTouches, snapshotHomePiAgent, diffSnapshots, killAll, save } from "./lib.mjs";
import { startFakeServer } from "./fake-server.mjs";

const before = snapshotHomePiAgent();
const fake = await startFakeServer();
const report = {};
const redact = (obj) => JSON.parse(JSON.stringify(obj, (k, v) => (["key", "access", "refresh"].includes(k) && typeof v === "string" ? `<${v.length} chars>` : v)));

async function scenario(name, { provider, method, fakeNet = true, answer, onEvent }) {
	const dirs = privateDirs(name);
	const created = new Set();
	const w = watch(dirs.agentDir, (_e, f) => f && created.add(f));
	const runner = startRunner(dirs, fakeNet ? fake.url : undefined);
	const ready = await runner.waitFor((r) => r.type === "ready", 20000);
	const transcript = [];
	const seen = new Set();
	const { id, result } = runner.request({ type: "login", provider, method }, 30000);
	const pump = setInterval(async () => {
		for (const r of runner.records) {
			if (seen.has(r) || r.type === "ready") continue;
			seen.add(r);
			transcript.push(r);
			if (r.type === "prompt") {
				const value = await answer(r.prompt, transcript);
				if (value !== undefined) runner.send({ type: "answer", promptId: r.promptId, value });
			}
			if (r.type === "event") await onEvent?.(r.event, runner, id);
		}
	}, 20);
	const res = await result.catch((e) => ({ timeout: e.message }));
	clearInterval(pump);
	runner.child.stdin.end();
	await runner.exit;
	w.close();
	let authJson = null, mode = null;
	try {
		authJson = redact(JSON.parse(readFileSync(join(dirs.agentDir, "auth.json"), "utf8")));
		mode = (statSync(join(dirs.agentDir, "auth.json")).mode & 0o777).toString(8);
	} catch {}
	report[name] = {
		readyMs: ready.ms,
		transcript: transcript.filter((r) => r.type !== "result"),
		result: res,
		authJson,
		authJsonMode: mode,
		agentDirMode: (statSync(dirs.agentDir).mode & 0o777).toString(8),
		agentDirEntriesSeenByWatch: [...created].sort(),
		fakeNetLines: runner.stderr.filter((l) => l.startsWith("[fake-net]")),
		piAgentTouches: piAgentTouches(runner),
		foreignTouches: foreignTouches(runner),
		otherStderr: runner.stderr.filter((l) => !l.startsWith("[fs-trace]") && !l.startsWith("[fake-net]")).slice(0, 10),
	};
}

// (a) API key
await scenario("a_apiKey_anthropic", { provider: "anthropic", method: "api_key", answer: () => "sk-ant-FAKE-spike-key" });

// (b1) Browser OAuth (Anthropic, "browser"): the "browser" is us, hitting pi's loopback callback.
let browserHit = null;
await scenario("b1_oauth_anthropic_browser", {
	provider: "anthropic",
	method: "oauth",
	answer: (p) => (p.type === "select" ? "browser" : undefined), // never answer the manual_code prompt: the callback should win
	onEvent: async (e) => {
		if (e.type !== "auth_url") return;
		const u = new URL(e.url);
		const redirect = new URL(u.searchParams.get("redirect_uri"));
		redirect.searchParams.set("code", "fake-auth-code");
		redirect.searchParams.set("state", u.searchParams.get("state"));
		const r = await fetch(redirect);
		browserHit = { redirectUri: u.searchParams.get("redirect_uri"), status: r.status, page: (await r.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) };
	},
});
report.b1_oauth_anthropic_browser.simulatedBrowser = browserHit;

// (b2) Copy-code OAuth (Anthropic, "copy_code"): the person pastes code#state.
await scenario("b2_oauth_anthropic_copy_code", {
	provider: "anthropic",
	method: "oauth",
	answer: (p, t) => {
		if (p.type === "select") return "copy_code";
		if (p.type === "manual_code") {
			const url = t.find((r) => r.type === "event" && r.event.type === "auth_url").event.url;
			return `fake-auth-code#${new URL(url).searchParams.get("state")}`;
		}
	},
});

// (b3) Browser OAuth with NO fake network: how far does it get without a provider?
browserHit = null;
await scenario("b3_oauth_anthropic_no_provider", {
	provider: "anthropic",
	method: "oauth",
	fakeNet: false,
	answer: (p) => (p.type === "select" ? "browser" : undefined),
	onEvent: async (e) => {
		if (e.type !== "auth_url") return;
		const u = new URL(e.url);
		const redirect = new URL(u.searchParams.get("redirect_uri"));
		redirect.searchParams.set("code", "fake-auth-code");
		redirect.searchParams.set("state", u.searchParams.get("state"));
		const r = await fetch(redirect);
		browserHit = { status: r.status, page: (await r.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) };
	},
});
report.b3_oauth_anthropic_no_provider.simulatedBrowser = browserHit;

// (c) Device code (GitHub Copilot)
await scenario("c_device_github_copilot", { provider: "github-copilot", method: "oauth", answer: (p) => (p.type === "text" ? "" : undefined) });

// (d) Cancel mid-flow: start Anthropic browser OAuth, then cancel the login.
await scenario("d_cancel_oauth", {
	provider: "anthropic",
	method: "oauth",
	answer: (p) => (p.type === "select" ? "browser" : undefined),
	onEvent: async (e, runner, id) => { if (e.type === "auth_url") setTimeout(() => runner.send({ type: "cancel", id }), 200); },
});

report.fakeServerLog = fake.log.map((e) => redact(e));
await fake.close();
await killAll();
report.homePiAgentDiff = diffSnapshots(before, snapshotHomePiAgent());
save("q1-login.json", report);
console.log(JSON.stringify(report, null, 2));
