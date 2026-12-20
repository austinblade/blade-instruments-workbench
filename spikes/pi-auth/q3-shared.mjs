#!/usr/bin/env node
// Q3 + Q5: three `rpc-entry` children and one auth-runner on one private agent
// dir. models.json points Anthropic at the fake server, so every model request
// shows which credential it carried.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { privateDirs, startRunner, startRpc, piAgentTouches, foreignTouches, snapshotHomePiAgent, diffSnapshots, killAll, save, sleep } from "./lib.mjs";
import { startFakeServer } from "./fake-server.mjs";

const before = snapshotHomePiAgent();
const fake = await startFakeServer({ refreshDelayMs: 400 });
const models = { providers: { anthropic: { baseUrl: fake.url } } };
const report = {};
const all = [];
const msgCreds = (since) => fake.log.filter((e) => e.path.endsWith("/messages") && e.at >= since).map((e) => e.credential);
const readAuth = (dirs) => JSON.parse(readFileSync(join(dirs.agentDir, "auth.json"), "utf8"));
const notifyOf = (c, start) => c.records.slice(start).filter((r) => r.type === "extension_ui_request" && r.method === "notify").map((r) => r.message);

async function login(runner, key) {
	const { result } = runner.request({ type: "login", provider: "anthropic", method: "api_key" });
	const p = await runner.waitFor((r) => r.type === "prompt" && !r.answered);
	p.answered = true;
	runner.send({ type: "answer", promptId: p.promptId, value: key });
	return (await result).ok;
}

// ---------------------------------------------------------------- A: credential written after the children started
{
	const dirs = privateDirs("shared", { models });
	const [c1, c2, c3] = ["c1", "c2", "c3"].map((name) => startRpc(dirs, fake.url, { name }));
	all.push(c1, c2, c3);
	const runner = startRunner(dirs, fake.url);
	all.push(runner);
	await runner.waitFor((r) => r.type === "ready", 20000);
	const A = (report.A_lateCredential = {});
	A.before = { c1: await c1.availableProviders(), c2: await c2.availableProviders(), c3: await c3.availableProviders() };
	A.loginOk = await login(runner, "sk-ant-FAKE-KEY-ONE");
	await sleep(300);

	// c1: nothing — plain RPC.
	A.c1_afterLogin_available = await c1.availableProviders();
	const anyModel = "claude-sonnet-4-5";
	A.c1_setModel = await c1.request({ type: "set_model", provider: "anthropic", modelId: anyModel }).then((r) => r.success || r.error);
	// c2: the extension command that calls ctx.modelRegistry.refresh().
	let s = c2.records.length;
	await c2.promptAndSettle("/workbench-reload-auth").catch((e) => e.message);
	A.c2_reloadNotify = notifyOf(c2, s);
	A.c2_afterReload_available = await c2.availableProviders();
	const anthropicModels = (await c2.request({ type: "get_available_models" })).data.models.filter((m) => m.provider === "anthropic").map((m) => m.id);
	A.anthropicModelCount = anthropicModels.length;
	const modelId = anthropicModels.includes(anyModel) ? anyModel : anthropicModels[0];
	A.modelUsed = modelId;
	A.c2_setModel = await c2.request({ type: "set_model", provider: "anthropic", modelId }).then((r) => r.success || r.error);
	let t = Date.now();
	A.c2_prompt = await c2.promptAndSettle("hello");
	A.c2_credentialSeenByProvider = msgCreds(t);
	// c3: does RPC `new_session` re-read credentials?
	await c3.request({ type: "new_session" });
	A.c3_afterNewSession_available = await c3.availableProviders();

	// ------------------------------------------------------------ B: key replaced while c2 runs, no reload
	const B = (report.B_keyRotatedUnderRunningChild = {});
	B.loginOk = await login(runner, "sk-ant-FAKE-KEY-TWO");
	t = Date.now();
	B.c2_prompt = await c2.promptAndSettle("again");
	B.c2_credentialSeenByProvider = msgCreds(t);

	// ------------------------------------------------------------ C (Q5): sign-out while c2 runs
	const C = (report.C_signOut = {});
	const { result } = runner.request({ type: "logout", provider: "anthropic" });
	C.logout = await result;
	C.authJsonAfter = readAuth(dirs);
	t = Date.now();
	C.c2_prompt = await c2.promptAndSettle("after logout");
	C.c2_credentialSeenByProvider = msgCreds(t);
	C.c2_available_stillListed = await c2.availableProviders();
	s = c2.records.length;
	await c2.promptAndSettle("/workbench-reload-auth").catch((e) => e.message);
	C.c2_afterReload_notify = notifyOf(c2, s);
	report.A_dirs = dirs.root;
}

// ---------------------------------------------------------------- D: expired OAuth, three children refresh at once
async function expiredOAuthRace(tag, refreshToken, seed) {
	const dirs = privateDirs(tag, { models });
	writeFileSync(join(dirs.agentDir, "auth.json"), JSON.stringify({ anthropic: { type: "oauth", access: "fake-access-EXPIRED", refresh: refreshToken, expires: Date.now() - 60_000 } }, null, 2), { mode: 0o600 });
	if (seed) fake.seedRefresh(refreshToken);
	const cs = ["d1", "d2", "d3"].map((name) => startRpc(dirs, fake.url, { name: `${tag}-${name}` }));
	all.push(...cs);
	const R = { available: await Promise.all(cs.map((c) => c.availableProviders())) };
	const ids = await Promise.all(cs.map(async (c) => (await c.request({ type: "get_available_models" })).data.models.find((m) => m.provider === "anthropic")?.id));
	R.setModel = await Promise.all(cs.map((c, i) => c.request({ type: "set_model", provider: "anthropic", modelId: ids[i] }).then((r) => r.success || r.error)));
	const t = Date.now();
	R.prompts = await Promise.all(cs.map((c) => c.promptAndSettle("go", 40000).catch((e) => ({ error: e.message }))));
	R.tokenEndpointCalls = fake.log.filter((e) => e.path === "/v1/oauth/token" && e.at >= t).map(({ refreshToken, result, at }) => ({ refreshToken, result, msAfterStart: at - t }));
	R.credentialsSeenByProvider = msgCreds(t);
	const a = readAuth(dirs).anthropic;
	R.authJsonAfter = a && { type: a.type, access: a.access, refresh: a.refresh, expiresInMin: Math.round((a.expires - Date.now()) / 60000) };
	R.piAgentTouches = cs.flatMap(piAgentTouches);
	R.stderrSample = cs.flatMap((c) => c.stderr.filter((l) => !l.startsWith("[fs-trace]"))).slice(0, 6);
	for (const c of cs) c.child.stdin.end();
	return R;
}
report.D_expiredOAuth_concurrentRefresh = await expiredOAuthRace("race", "fake-refresh-0", true);
report.E_expiredOAuth_revokedRefreshToken = await expiredOAuthRace("dead", "fake-refresh-REVOKED", false);

report.piAgentTouches = all.flatMap(piAgentTouches);
report.foreignTouches = [...new Set(all.flatMap(foreignTouches))];
report.fakeNet = [...new Set(all.flatMap((c) => c.stderr.filter((l) => l.startsWith("[fake-net]"))))];
await fake.close();
await killAll();
report.homePiAgentDiff = diffSnapshots(before, snapshotHomePiAgent());
save("q3-shared.json", report);
console.log(JSON.stringify(report, null, 2));
