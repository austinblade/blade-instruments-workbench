// Shared spike plumbing: private temp dirs, the env allowlist, spawning the
// auth-runner and RPC children (with the fs trace and fake network preloaded),
// and a stat-only snapshot of ~/.pi/agent to diff before/after.
import { spawn } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const here = fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "");
export const rpcEntry = fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent/rpc-entry"));
const HOME_PI_AGENT = join(homedir(), ".pi", "agent");
export const children = new Set();

/** A fresh private agent dir, session dir and cwd, all under the OS temp dir (outside $HOME). */
export function privateDirs(tag, { models } = {}) {
	const root = mkdtempSync(join(tmpdir(), `pi-auth-${tag}-`));
	const agentDir = join(root, "agent");
	const sessionDir = join(root, "sessions");
	const cwd = join(root, "cwd");
	for (const d of [agentDir, sessionDir, cwd]) mkdirSync(d);
	if (models) writeFileSync(join(agentDir, "models.json"), JSON.stringify(models, null, 2));
	return { root, agentDir, sessionDir, cwd };
}

export function env(dirs, fakeUrl) {
	return {
		PATH: process.env.PATH,
		HOME: process.env.HOME,
		PI_CODING_AGENT_DIR: dirs.agentDir,
		PI_CODING_AGENT_SESSION_DIR: dirs.sessionDir,
		PI_OFFLINE: "1",
		...(fakeUrl ? { FAKE_NET_URL: fakeUrl } : {}),
		SPIKE_TRACE_ALLOW: [here, dirs.root].join(":"),
	};
}

// fake-net is always loaded: without FAKE_NET_URL it refuses every non-loopback fetch.
const preload = () => ["--import", join(here, "trace-fs.mjs"), "--import", join(here, "fake-net.mjs")];

/** Spawn a JSONL child; returns {child, records, stderr, send, waitFor, exit}. */
function jsonlChild(args, { dirs, fakeUrl, name }) {
	const child = spawn(process.execPath, [...preload(), ...args], { cwd: dirs.cwd, env: env(dirs, fakeUrl), stdio: ["pipe", "pipe", "pipe"] });
	children.add(child);
	const records = [];
	const stderr = [];
	const waiters = [];
	let buf = Buffer.alloc(0);
	child.stdout.on("data", (c) => {
		buf = Buffer.concat([buf, c]);
		let i;
		while ((i = buf.indexOf(0x0a)) !== -1) {
			let line = buf.subarray(0, i).toString("utf8");
			buf = buf.subarray(i + 1);
			if (line.endsWith("\r")) line = line.slice(0, -1);
			let rec;
			try { rec = JSON.parse(line); } catch { rec = { raw: line }; }
			records.push(rec);
			for (const w of [...waiters]) if (w.pred(rec)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(rec); }
		}
	});
	let errBuf = "";
	child.stderr.on("data", (d) => {
		errBuf += d;
		let i;
		while ((i = errBuf.indexOf("\n")) !== -1) { stderr.push(errBuf.slice(0, i)); errBuf = errBuf.slice(i + 1); }
	});
	const exit = new Promise((r) => child.on("exit", (code, signal) => { children.delete(child); r({ code, signal }); }));
	const send = (rec) => child.stdin.write(JSON.stringify(rec) + "\n");
	const waitFor = (pred, ms = 15000) => {
		const hit = records.find(pred);
		if (hit) return Promise.resolve(hit);
		return new Promise((resolve, reject) => {
			const w = { pred, resolve };
			waiters.push(w);
			setTimeout(() => { if (waiters.includes(w)) { waiters.splice(waiters.indexOf(w), 1); reject(new Error(`${name}: timeout waiting`)); } }, ms);
		});
	};
	return { name, child, records, stderr, send, waitFor, exit };
}

let reqSeq = 0;
export function startRunner(dirs, fakeUrl) {
	const c = jsonlChild([join(here, "auth-runner.mjs")], { dirs, fakeUrl, name: "runner" });
	c.request = (msg, ms) => { const id = `r${++reqSeq}`; c.send({ ...msg, id }); return { id, result: c.waitFor((r) => r.type === "result" && r.id === id, ms) }; };
	return c;
}

export function startRpc(dirs, fakeUrl, { name = "rpc", extra = [] } = {}) {
	const args = [rpcEntry, "--agent-dir", dirs.agentDir, "--session-dir", dirs.sessionDir, "--no-session", "--no-context-files", "--no-skills", "--no-approve", "--offline", "-e", join(here, "ext", "reload-auth.ts"), ...extra];
	const c = jsonlChild(args, { dirs, fakeUrl, name });
	c.request = (cmd, ms) => { const id = `${name}-${++reqSeq}`; c.send({ ...cmd, id }); return c.waitFor((r) => r.type === "response" && r.id === id, ms); };
	c.availableProviders = async () => [...new Set(((await c.request({ type: "get_available_models" })).data?.models ?? []).map((m) => m.provider))];
	c.promptAndSettle = async (message, ms = 20000) => {
		const start = c.records.length;
		const res = await c.request({ type: "prompt", message });
		if (!res.success) return { response: res };
		if (res.data?.disposition === "handled") { await sleep(300); return { response: { success: true, data: res.data } }; }
		await c.waitFor((r, idx) => r.type === "agent_settled" && c.records.indexOf(r) >= start, ms);
		const tail = c.records.slice(start);
		const assistant = tail.filter((r) => r.type === "message_end" && r.message?.role === "assistant").map((r) => ({ stopReason: r.message.stopReason, error: r.message.errorMessage ?? null, text: r.message.content?.map((p) => p.text).filter(Boolean).join("") }));
		return { response: { success: res.success, data: res.data }, assistant };
	};
	return c;
}

/** fs-trace lines that name anything under ~/.pi/agent (the thing that must never be touched). */
export function piAgentTouches(c) {
	return c.stderr.filter((l) => l.startsWith("[fs-trace]") && l.includes(HOME_PI_AGENT));
}
/** All fs-trace lines (outside the spike dir and private dirs), for the record. */
export function foreignTouches(c) {
	return [...new Set(c.stderr.filter((l) => l.startsWith("[fs-trace]")).map((l) => l.replace(/^\[fs-trace\] \S+ /, "")))];
}

/** Stat-only snapshot of ~/.pi/agent's top level (names, size, mtime, ctime). Reads no contents. */
export function snapshotHomePiAgent() {
	const snap = {};
	let names = [];
	try { names = readdirSync(HOME_PI_AGENT); } catch { return { missing: true }; }
	for (const n of names.sort()) {
		const s = lstatSync(join(HOME_PI_AGENT, n));
		snap[n] = `${s.isDirectory() ? "d" : "f"} size=${s.size} mtime=${s.mtimeMs} ctime=${s.ctimeMs}`;
	}
	return snap;
}
export function diffSnapshots(a, b) {
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
	return [...keys].filter((k) => a[k] !== b[k]).map((k) => ({ entry: k, before: a[k] ?? null, after: b[k] ?? null }));
}

export async function killAll() {
	for (const c of children) {
		c.stdin.end();
	}
	await new Promise((r) => setTimeout(r, 300));
	for (const c of children) c.kill("SIGKILL");
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function save(name, obj) {
	writeFileSync(join(here, ".state", name), JSON.stringify(obj, null, 2));
}
