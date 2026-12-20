#!/usr/bin/env node
// Q4: list every provider pi knows, which are OAuth / API key, which are signed
// in — with no secret on the wire — and what that costs. Also re-checks two
// side findings: does RPC `new_session` / `switch_session` pick up a credential
// written after start, and does `--no-skills` stop the ~/.agents/skills reads?
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { privateDirs, startRunner, startRpc, piAgentTouches, foreignTouches, snapshotHomePiAgent, diffSnapshots, killAll, save, sleep } from "./lib.mjs";

const before = snapshotHomePiAgent();
const report = {};
const dirs = privateDirs("list");
// Seed one credential of each kind (fake) so "signed in" has something to show.
writeFileSync(join(dirs.agentDir, "auth.json"), JSON.stringify({
	anthropic: { type: "api_key", key: "sk-ant-FAKE" },
	"github-copilot": { type: "oauth", access: "FAKE", refresh: "FAKE", expires: Date.now() + 3_600_000 },
}), { mode: 0o600 });

const runs = [];
for (let i = 0; i < 3; i++) {
	const t = performance.now();
	const runner = startRunner(dirs);
	const ready = await runner.waitFor((r) => r.type === "ready", 20000);
	const { result } = runner.request({ type: "providers" });
	const res = await result;
	const wall = Math.round(performance.now() - t);
	const rssKb = Number(execFileSync("ps", ["-o", "rss=", "-p", String(runner.child.pid)]).toString().trim());
	runs.push({ spawnToReadyMs: ready.ms, spawnToListMs: wall, rssMb: Math.round(rssKb / 1024), data: res.data, touches: piAgentTouches(runner), foreign: foreignTouches(runner) });
	runner.child.stdin.end();
	await runner.exit;
}
const { providers, credentials } = runs[0].data;
const secretish = JSON.stringify(runs[0].data).match(/FAKE/g);
report.timings = runs.map(({ spawnToReadyMs, spawnToListMs, rssMb }) => ({ spawnToReadyMs, spawnToListMs, rssMb }));
report.count = providers.length;
report.oauthOnly = providers.filter((p) => p.oauth && !p.apiKey).map((p) => p.id);
report.apiKeyOnly = providers.filter((p) => p.apiKey && !p.oauth).map((p) => p.id);
report.both = providers.filter((p) => p.apiKey && p.oauth).map((p) => p.id);
report.ambientOnly = providers.filter((p) => p.apiKey && !p.apiKey.interactive).map((p) => `${p.id} (${p.apiKey.name})`);
report.configured = providers.filter((p) => p.status.configured).map((p) => ({ id: p.id, status: p.status }));
report.credentials = credentials;
report.statusShapes = [...new Set(providers.map((p) => JSON.stringify(Object.keys(p.status).sort())))];
report.sample = providers.filter((p) => ["anthropic", "openai", "github-copilot", "amazon-bedrock", "google-vertex", "ollama"].includes(p.id));
report.secretsInListing = secretish ? secretish.length : 0;
report.listingTouches = runs.flatMap((r) => r.touches);
report.listingForeign = [...new Set(runs.flatMap((r) => r.foreign))];

// ---------------------------------------------------------------- new_session / switch_session after a late credential
{
	const d = privateDirs("reopen");
	const persisted = startRpc(d, undefined, { name: "persist", extra: [] });
	// startRpc passes --no-session; a second child without it to test switch_session.
	const args = persisted; // keep reference for cleanup
	const r = {};
	r.before = await persisted.availableProviders();
	writeFileSync(join(d.agentDir, "auth.json"), JSON.stringify({ anthropic: { type: "api_key", key: "sk-ant-FAKE" } }));
	await sleep(200);
	r.afterWrite = await persisted.availableProviders();
	r.newSession = (await persisted.request({ type: "new_session" })).success;
	r.afterNewSession = await persisted.availableProviders();
	report.newSessionPicksUpCredential = r;
	persisted.child.stdin.end();
}
{
	const d = privateDirs("switch");
	const { spawnRpcPersisted } = await import("./lib.mjs").then((m) => ({ spawnRpcPersisted: (dd) => m.startRpc(dd, undefined, { name: "sw" }) }));
	const c = spawnRpcPersisted(d);
	const r = {};
	const state = (await c.request({ type: "get_state" })).data;
	r.sessionFile = state.sessionFile ?? null;
	r.before = await c.availableProviders();
	writeFileSync(join(d.agentDir, "auth.json"), JSON.stringify({ anthropic: { type: "api_key", key: "sk-ant-FAKE" } }));
	await sleep(200);
	r.afterWrite = await c.availableProviders();
	const sw = await c.request({ type: "get_commands" });
	r.skillCommands = (sw.data?.commands ?? []).filter((x) => String(x.name ?? x).startsWith("skill")).map((x) => x.name ?? x);
	r.foreign = foreignTouches(c);
	r.foreignOps = c.stderr.filter((l) => l.includes(".agents/skills")).slice(0, 6);
	report.noSkillsCheck = r;
	c.child.stdin.end();
}

await killAll();
report.homePiAgentDiff = diffSnapshots(before, snapshotHomePiAgent());
save("q4-list.json", report);
console.log(JSON.stringify(report, null, 2));
