#!/usr/bin/env node
// Spike: drive a pinned, private pi over `--mode rpc` from our own Node code.
//
//   node run.mjs            # all probes
//   node run.mjs --keep     # keep the temp agent dir for inspection
//
// Never touches ~/.pi and never runs the `pi` on PATH: the child is
// process.execPath + the pinned package's `./rpc-entry` export, with an
// environment built from an allowlist.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const keep = process.argv.includes("--keep");
// --private-home: give pi a HOME of its own as well, to show what HOME alone still leaks in.
const privateHome = process.argv.includes("--private-home");

// --- the pinned pi --------------------------------------------------------
const rpcEntry = fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent/rpc-entry"));

// --- private state --------------------------------------------------------
const stateRoot = join(here, ".state");
mkdirSync(stateRoot, { recursive: true });
const agentDir = mkdtempSync(join(stateRoot, "agent-"));
const sessionDir = join(agentDir, "sessions");
// The Session's project: outside ~/.pi entirely, so no ancestor walk can land there.
const projectDir = mkdtempSync(join(tmpdir(), "pi-spike-project-"));
writeFileSync(join(projectDir, "README.md"), "spike project\n");
const home = privateHome ? mkdtempSync(join(stateRoot, "home-")) : (process.env.HOME ?? homedir());

// --- ~/.pi watch (stat only, never read) ----------------------------------
const globalPi = join(homedir(), ".pi", "agent");
const watched = ["settings.json", "auth.json", "models.json", "sessions"].map((f) => join(globalPi, f));
const statAll = () =>
	Object.fromEntries(
		watched.map((p) => {
			try {
				const s = statSync(p);
				return [p, { mtimeMs: s.mtimeMs, atimeMs: s.atimeMs, size: s.size }];
			} catch {
				return [p, null];
			}
		}),
	);
const sessionsCount = () => {
	try {
		return readdirSync(join(globalPi, "sessions")).length; // directory listing only
	} catch {
		return null;
	}
};

// --- the child ------------------------------------------------------------
function childEnv() {
	// Allowlist. Nothing else from process.env reaches pi (no API keys, no HERDR_*, no PI_* of ours).
	return {
		PATH: process.env.PATH ?? "/usr/bin:/bin",
		HOME: home,
		PI_CODING_AGENT_DIR: agentDir,
		PI_CODING_AGENT_SESSION_DIR: sessionDir,
		PI_OFFLINE: "1",
		// Spike instrumentation only (read by trace-fs.mjs, not by pi).
		SPIKE_TRACE_ALLOW: [here.replace(/\/$/, ""), agentDir].join(":"),
	};
}

function startPi({ answerSelect = true } = {}) {
	const args = [
		"--import", join(here, "trace-fs.mjs"), // spike instrumentation: log fs access outside our dirs
		rpcEntry, // rpc-entry prepends `--mode rpc`
		"--agent-dir", agentDir,
		"--session-dir", sessionDir,
		"--no-context-files",
		"--no-approve",
		"--offline",
		"-e", join(here, "ext/workbench-tools.ts"),
		"-e", join(here, "ext/scripted-provider.ts"),
	];
	const child = spawn(process.execPath, args, { cwd: projectDir, env: childEnv(), stdio: ["pipe", "pipe", "pipe"] });
	const log = [];
	const listeners = new Set();
	const pending = new Map();
	let stderr = "";
	let nextId = 1;

	// Strict JSONL: split on LF only, strip a trailing CR. No readline (U+2028/2029 are legal in JSON strings).
	let buf = Buffer.alloc(0);
	child.stdout.on("data", (chunk) => {
		buf = Buffer.concat([buf, chunk]);
		let nl;
		while ((nl = buf.indexOf(0x0a)) !== -1) {
			let line = buf.subarray(0, nl);
			buf = buf.subarray(nl + 1);
			if (line.length && line[line.length - 1] === 0x0d) line = line.subarray(0, -1);
			if (!line.length) continue;
			const rec = JSON.parse(line.toString("utf8"));
			log.push(rec);
			if (rec.type === "response" && rec.id && pending.has(rec.id)) {
				pending.get(rec.id)(rec);
				pending.delete(rec.id);
			}
			for (const l of listeners) l(rec);
		}
	});
	child.stderr.on("data", (d) => (stderr += d));
	const exited = new Promise((resolve) => child.on("exit", (code, signal) => resolve({ code, signal })));

	const send = (cmd) => child.stdin.write(JSON.stringify(cmd) + "\n");
	const request = (cmd, timeoutMs = 15000) =>
		new Promise((resolve, reject) => {
			const id = `req-${nextId++}`;
			const t = setTimeout(() => reject(new Error(`timeout: ${cmd.type}\n${stderr}`)), timeoutMs);
			pending.set(id, (r) => (clearTimeout(t), resolve(r)));
			send({ ...cmd, id });
		});
	const waitFor = (pred, timeoutMs = 15000) =>
		new Promise((resolve, reject) => {
			const t = setTimeout(() => (listeners.delete(fn), reject(new Error("waitFor timeout"))), timeoutMs);
			const fn = (rec) => {
				if (pred(rec)) (clearTimeout(t), listeners.delete(fn), resolve(rec));
			};
			listeners.add(fn);
		});
	// The host's side of extension dialogs: answer `select` with "right".
	listeners.add((rec) => {
		if (answerSelect && rec.type === "extension_ui_request" && rec.method === "select") {
			send({ type: "extension_ui_response", id: rec.id, value: "right" });
		}
	});
	return { child, log, request, waitFor, exited, stderr: () => stderr, send };
}

const brief = (rec) => {
	const { type } = rec;
	if (type === "response") return `response ${rec.command} success=${rec.success}${rec.error ? " error=" + rec.error : ""}`;
	if (type === "extension_ui_request") return `extension_ui_request ${rec.method} ${JSON.stringify(rec.message ?? rec.title ?? rec.statusText ?? rec.widgetLines ?? "")}`;
	if (type?.startsWith("tool_execution")) return `${type} ${rec.toolName} ${rec.toolCallId}${rec.result ? " result=" + JSON.stringify(rec.result).slice(0, 200) : ""}${rec.partialResult ? " partial=" + JSON.stringify(rec.partialResult).slice(0, 120) : ""}${rec.args ? " args=" + JSON.stringify(rec.args) : ""}`;
	if (type?.startsWith("message_")) return `${type} role=${rec.message?.role}${rec.message?.customType ? " customType=" + rec.message.customType : ""}${rec.assistantMessageEvent ? " " + rec.assistantMessageEvent.type : ""}`;
	return type;
};

// --- probes ---------------------------------------------------------------
const before = statAll();
const beforeSessions = sessionsCount();
const report = { home: privateHome ? "private" : "inherited", rpcEntry: relative(here, rpcEntry), agentDir: relative(here, agentDir), projectDir, env: Object.keys(childEnv()) };

const pi = startPi();
const t0 = Date.now();

// Q1: starts and answers state/commands
const state = await pi.request({ type: "get_state" });
report.startupMs = Date.now() - t0;
report.get_state = state.data;
const commands = await pi.request({ type: "get_commands" });
report.get_commands = commands.data?.commands?.map((c) => `${c.source}:${c.name}`);
const models = await pi.request({ type: "get_available_models" });
report.availableModels = models.data?.models?.map((m) => `${m.provider}/${m.id}`);

// Q3: is the adapter-supplied tool registered? No RPC command lists tools, so ask the extension.
const startupNotify = pi.log.filter((r) => r.type === "extension_ui_request" && r.message?.startsWith("workbench:tools"));
const m0 = pi.log.length;
await pi.request({ type: "prompt", message: "/workbench-tools" });
report.toolsRegistered = {
	atSessionStart: startupNotify.map((r) => r.message),
	onDemand: pi.log.slice(m0).filter((r) => r.type === "extension_ui_request").map((r) => r.message),
};

// Q3a: back-channels with no model — the extension command
const mark = pi.log.length;
// U+2028 inside a JSON string: legal, and the reason not to use readline.
const ping = await pi.request({ type: "prompt", message: "/workbench-ping hello\u2028world" });
await new Promise((r) => setTimeout(r, 300));
report.ping = { response: ping.data, stream: pi.log.slice(mark).map(brief) };
report.u2028Survived = pi.log.slice(mark).some((r) => r.type === "extension_ui_request" && r.message === "workbench:ping hello\u2028world");
const entries = await pi.request({ type: "get_entries" });
report.entriesAfterPing = entries.data?.entries?.map((e) => `${e.type}${e.customType ? ":" + e.customType : ""}`);

// Q3b: a tool call over the stream, driven by the scripted offline model
const setModel = await pi.request({ type: "set_model", provider: "spike", modelId: "scripted" });
report.set_model = setModel.success ? "ok" : setModel.error;
const mark2 = pi.log.length;
const settled = pi.waitFor((r) => r.type === "agent_settled", 20000);
const prompt = await pi.request({ type: "prompt", message: "open an aside please" });
await settled;
report.toolRun = { response: prompt.data, stream: pi.log.slice(mark2).filter((r) => !(r.type === "message_update")).map(brief) };
report.firstTurnSystemMessageToolsAdded = pi.log.slice(mark2).find((r) => r.type === "message_end" && r.message?.role === "system")?.message?.toolsAdded?.map((t) => t.name);
report.toolEventsRaw = pi.log.slice(mark2).filter((r) => r.type?.startsWith("tool_execution"));

// Q4: shutdown by closing stdin
const tClose = Date.now();
pi.child.stdin.end();
const exit = await Promise.race([pi.exited, new Promise((r) => setTimeout(() => r("TIMEOUT"), 10000))]);
report.shutdown = { exit, ms: Date.now() - tClose };
report.fsTraceOutsideOurDirs = pi.stderr().split("\n").filter((l) => l.startsWith("[fs-trace]"));
report.stderrOther = pi.stderr().split("\n").filter((l) => l && !l.startsWith("[fs-trace]"));
if (exit === "TIMEOUT") pi.child.kill("SIGKILL");

// Q4b: close stdin mid-run, while the tool is blocked on an unanswered dialog
{
	const pi2 = startPi({ answerSelect: false });
	await pi2.request({ type: "set_model", provider: "spike", modelId: "scripted" });
	const blocked = pi2.waitFor((r) => r.type === "extension_ui_request" && r.method === "select");
	await pi2.request({ type: "prompt", message: "open an aside please" });
	await blocked;
	const tc = Date.now();
	pi2.child.stdin.end();
	const exit2 = await Promise.race([pi2.exited, new Promise((r) => setTimeout(() => r("TIMEOUT after 10s"), 10000))]);
	if (typeof exit2 === "string") pi2.child.kill("SIGTERM");
	const exit3 = typeof exit2 === "string" ? await Promise.race([pi2.exited, new Promise((r) => setTimeout(() => r("TIMEOUT after SIGTERM"), 5000))]) : undefined;
	report.shutdownMidDialog = {
		exit: exit2, afterSigterm: exit3, ms: Date.now() - tc,
		tail: pi2.log.slice(-6).map(brief),
		stderr: pi2.stderr().split("\n").filter((l) => l && !l.startsWith("[fs-trace]")),
	};
}

// Q1 evidence: ~/.pi untouched
const after = statAll();
report.globalPi = {
	unchanged: JSON.stringify(before) === JSON.stringify(after),
	sessionsCountBefore: beforeSessions,
	sessionsCountAfter: sessionsCount(),
	before,
	after,
};
report.privateAgentDirListing = readdirSync(agentDir, { recursive: true }).sort();

writeFileSync(join(stateRoot, privateHome ? "last-report-private-home.json" : "last-report.json"), JSON.stringify({ report, log: pi.log }, null, 2));
console.log(JSON.stringify(report, null, 2));
if (!keep) rmSync(agentDir, { recursive: true, force: true });
rmSync(projectDir, { recursive: true, force: true });
if (privateHome && !keep) rmSync(home, { recursive: true, force: true });
