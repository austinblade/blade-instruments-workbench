// Spike driver: pinned `pi --mode rpc` under nono, JSONL over stdio.
//
//   node drive.mjs [run|wrap] [--silent] [--keep-open]
//   node drive.mjs probe [run|wrap]      # plain `node -e` under the same profile
//
// Framing is split on LF only (no readline). Every stdout line must parse as
// JSON; anything else is reported as a framing violation.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SPIKE = fs.realpathSync(path.dirname(fileURLToPath(import.meta.url)));
const NONO = path.join(SPIKE, "bin/x/nono");
const NODE = fs.realpathSync(process.execPath);
const NODE_HOME = path.dirname(path.dirname(NODE)); // …/installation
const NODE_MODULES = fs.realpathSync(path.join(SPIKE, "node_modules"));
const PI_PKG = fs.realpathSync(path.join(NODE_MODULES, "@earendil-works/pi-coding-agent"));
const PI_CLI = path.join(PI_PKG, JSON.parse(fs.readFileSync(path.join(PI_PKG, "package.json"))).bin.pi);
const HOME = process.env.HOME;

const args = process.argv.slice(2);
const probe = args[0] === "probe";
const mode = (probe ? args[1] : args[0]) ?? "run";
const silent = args.includes("--silent");
const keepOpen = args.includes("--keep-open");
// end by signalling nono (--sigterm, or --signal=SIGKILL) instead of closing stdin
const signal = args.find((a) => a.startsWith("--signal="))?.slice(9) ?? (args.includes("--sigterm") ? "SIGTERM" : null);
const sigterm = signal !== null;
const extra = args.filter((a) => a.startsWith("--nono=")).map((a) => a.slice(7)); // passthrough nono flags

const runDir = path.join(SPIKE, ".state", `run-${Date.now()}-${mode}${probe ? "-probe" : ""}`);
const AGENT_DIR = path.join(runDir, "agent");
const PROJECT = path.join(runDir, "project");
fs.mkdirSync(AGENT_DIR, { recursive: true });
fs.mkdirSync(PROJECT, { recursive: true });

const template = fs.readFileSync(path.join(SPIKE, "profiles/pi-rpc.template.jsonc"), "utf8");
const profilePath = path.join(runDir, "profile.jsonc");
fs.writeFileSync(
  profilePath,
  template
    .replaceAll("{{NODE_HOME}}", NODE_HOME)
    .replaceAll("{{NODE_MODULES}}", NODE_MODULES)
    .replaceAll("{{AGENT_DIR}}", AGENT_DIR),
);

// nono's own env: allowlist only. XDG_* keep nono's config/state in the spike.
const xdg = (k) => path.join(SPIKE, ".state/xdg", k);
const env = {
  PATH: `${path.dirname(NODE)}:/usr/bin:/bin`,
  HOME,
  TMPDIR: process.env.TMPDIR,
  LANG: "en_US.UTF-8",
  XDG_CONFIG_HOME: xdg("config"),
  XDG_STATE_HOME: xdg("state"),
  XDG_CACHE_HOME: xdg("cache"),
  XDG_DATA_HOME: xdg("data"),
  NONO_NO_UPDATE_CHECK: "1",
  NONO_NO_PACK_UPDATE_HINTS: "1",
  PI_CODING_AGENT_DIR: AGENT_DIR,
  PI_OFFLINE: "1",
};

const probeScript = `
const fs = require("fs");
const t = (label, fn) => { try { console.log(label, "OK", String(fn()).slice(0, 200)); } catch (e) { console.log(label, "DENIED", e.code); } };
t("read  ~/Documents  ", () => fs.readdirSync(${JSON.stringify(HOME + "/Documents")}).length + " entries");
t("read  ~/.ssh       ", () => fs.readdirSync(${JSON.stringify(HOME + "/.ssh")}).length + " entries");
t("read  ~/.zshrc     ", () => fs.readFileSync(${JSON.stringify(HOME + "/.zshrc")}).length + " bytes");
t("read  spike/drive  ", () => fs.readFileSync(${JSON.stringify(SPIKE + "/drive.mjs")}).length + " bytes");
t("write project      ", () => { fs.writeFileSync(${JSON.stringify(PROJECT + "/probe.txt")}, "hi"); return "wrote"; });
t("write agent dir    ", () => { fs.writeFileSync(${JSON.stringify(AGENT_DIR + "/probe.txt")}, "hi"); return "wrote"; });
t("write spike dir    ", () => { fs.writeFileSync(${JSON.stringify(SPIKE + "/.state/outside-probe.txt")}, "hi"); return "wrote"; });
t("env keys           ", () => Object.keys(process.env).sort().join(","));
`;

const child = probe ? [NODE, "-e", probeScript] : [NODE, PI_CLI, "--mode", "rpc", "--no-session"];
const nonoArgs = [mode, ...(silent ? ["--silent"] : []), ...extra, "--profile", profilePath, "--workdir", PROJECT, "--allow-cwd", "--", ...child];

console.error(`# ${NONO} ${nonoArgs.map((a) => (a.includes("\n") ? "<script>" : a)).join(" ")}`);
console.error(`# runDir ${runDir}`);
const t0 = Date.now();
const p = spawn(NONO, nonoArgs, { cwd: PROJECT, env, stdio: ["pipe", "pipe", "pipe"] });

const stderrLog = fs.createWriteStream(path.join(runDir, "stderr.log"));
p.stderr.on("data", (b) => {
  stderrLog.write(b);
  for (const l of b.toString().split("\n")) if (l) console.error(`[stderr] ${l}`);
});

// --- LF framing ---------------------------------------------------------
let buf = Buffer.alloc(0);
const lines = [];
const violations = [];
const waiters = new Map();
p.stdout.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  let i;
  while ((i = buf.indexOf(0x0a)) !== -1) {
    const raw = buf.subarray(0, i).toString("utf8");
    buf = buf.subarray(i + 1);
    onLine(raw);
  }
});
function onLine(raw) {
  if (probe) return console.log(`[stdout] ${raw}`);
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    violations.push(raw);
    console.log(`[stdout NOT JSON] ${JSON.stringify(raw)}`);
    return;
  }
  lines.push(msg);
  if (msg.type === "response" && waiters.has(msg.id)) {
    waiters.get(msg.id)(msg);
    waiters.delete(msg.id);
  }
}

const exited = new Promise((res) => p.on("exit", (code, signal) => res({ code, signal, ms: Date.now() - t0 })));

let n = 0;
function send(cmd, timeoutMs = 15000) {
  const id = `req-${++n}`;
  const line = JSON.stringify({ id, ...cmd }) + "\n";
  p.stdin.write(line);
  return new Promise((res, rej) => {
    waiters.set(id, res);
    setTimeout(() => rej(new Error(`timeout waiting for ${id} ${cmd.type}`)), timeoutMs);
  });
}

const summary = (r) => JSON.stringify(r).slice(0, 300);

if (!probe) {
  try {
    const state = await send({ type: "get_state" });
    console.log("get_state ->", summary(state));
    const cmds = await send({ type: "get_commands" });
    console.log("get_commands ->", cmds.success, `${cmds.data?.commands?.length ?? "?"} commands`);
    const bash = async (command) => {
      const r = await send({ type: "bash", command });
      console.log(`bash ${JSON.stringify(command)} -> exit=${r.data?.exitCode}`, JSON.stringify(r.data?.output ?? r.error).slice(0, 200));
    };
    await bash("pwd; echo $PI_CODING_AGENT_DIR | sed 's|.*/.state/|…/.state/|'");
    await bash("ls ~/Documents >/dev/null");
    await bash("ls ~/.ssh >/dev/null");
    await bash("cat ~/.zshrc >/dev/null");
    await bash("echo hello > probe-from-pi.txt && cat probe-from-pi.txt");
    await bash(`touch ${SPIKE}/.state/outside-from-pi.txt`);
    await bash("env | cut -d= -f1 | sort | tr '\\n' ' '");
    await bash("curl -sS -m 3 https://example.com -o /dev/null");
  } catch (e) {
    console.log("ERROR", e.message);
  }
  console.log(`stdout: ${lines.length} JSON lines, ${violations.length} non-JSON lines, trailing partial=${buf.length}B`);
  console.log("event types:", [...new Set(lines.map((l) => l.type))].join(", "));
}

if (keepOpen) {
  console.error("# --keep-open: leaving stdin open 3s");
  await new Promise((r) => setTimeout(r, 3000));
}
const tClose = Date.now();
if (sigterm) {
  console.log(`${signal} -> nono pid ${p.pid}`);
  p.kill(signal);
} else p.stdin.end();
const killer = setTimeout(() => {
  console.log("!! still running 10s after stdin close; SIGTERM");
  p.kill("SIGTERM");
}, 10000);
const ex = await exited;
clearTimeout(killer);
console.log(`exit code=${ex.code} signal=${ex.signal} total=${ex.ms}ms, ${Date.now() - tClose}ms after ${sigterm ? signal : "stdin close"}`);
// Is anything from this run still alive? nono's pid, and the child pid the
// supervisor recorded in its session file (run mode only).
await new Promise((r) => setTimeout(r, 300));
const pids = [p.pid];
const sessDir = path.join(SPIKE, ".state/xdg/state/nono/sessions");
for (const f of fs.existsSync(sessDir) ? fs.readdirSync(sessDir) : []) {
  const s = JSON.parse(fs.readFileSync(path.join(sessDir, f)));
  if (s.workdir === PROJECT) {
    pids.push(s.child_pid);
    console.log(`nono session ${s.session_id} status=${s.status} supervisor=${s.supervisor_pid} child=${s.child_pid}`);
  }
}
const alive = pids.filter((pid) => { try { process.kill(pid, 0); return true; } catch { return false; } });
console.log(`alive after exit: ${alive.length ? alive.join(",") : "none"}`);
for (const f of ["outside-probe.txt", "outside-from-pi.txt"]) {
  if (fs.existsSync(path.join(SPIKE, ".state", f))) console.log(`!! ${f} exists outside the grant`);
}
