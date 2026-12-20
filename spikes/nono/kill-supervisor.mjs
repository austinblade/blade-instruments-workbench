// If the nono supervisor dies (SIGKILL), does the sandboxed child die with it?
//
//   node kill-supervisor.mjs [run|wrap]
//
// Node destroys a ChildProcess's stdin pipe when the child exits, which would
// hand the grandchild an EOF and hide the answer. So stdin here is a FIFO whose
// write end this script keeps open on its own: only nono's death can matter.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SPIKE = fs.realpathSync(path.dirname(fileURLToPath(import.meta.url)));
const NONO = path.join(SPIKE, "bin/x/nono");
const mode = process.argv[2] ?? "run";
const dir = path.join(SPIKE, ".state", `kill-${Date.now()}`);
fs.mkdirSync(dir, { recursive: true });
const fifo = path.join(dir, "stdin.fifo");
execFileSync("/usr/bin/mkfifo", [fifo]);
const keep = fs.openSync(fifo, fs.constants.O_RDWR); // our own write end, kept open
const rd = fs.openSync(fifo, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);

const xdg = (k) => path.join(SPIKE, ".state/xdg", k);
const env = {
  PATH: "/usr/bin:/bin", HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
  XDG_CONFIG_HOME: xdg("config"), XDG_STATE_HOME: xdg("state"), XDG_CACHE_HOME: xdg("cache"), XDG_DATA_HOME: xdg("data"),
  NONO_NO_UPDATE_CHECK: "1",
};
// `cat` reads stdin until EOF: it only exits on its own if stdin closes.
const p = spawn(NONO, [mode, "-s", "--allow-cwd", "--", "/bin/cat"], { cwd: "/private/tmp", env, stdio: [rd, "pipe", "pipe"] });
fs.closeSync(rd);
await new Promise((r) => setTimeout(r, 1500));
const kids = () => { try { return execFileSync("/usr/bin/pgrep", ["-P", String(p.pid)]).toString().trim().split("\n"); } catch { return []; } };
const catPid = mode === "wrap" ? p.pid : Number(kids().find((k) => execFileSync("/bin/ps", ["-o", "comm=", "-p", k]).toString().includes("cat")));
console.log(`nono pid ${p.pid}, cat pid ${catPid}`);
p.kill("SIGKILL");
await new Promise((r) => setTimeout(r, 1000));
let alive;
try { process.kill(catPid, 0); alive = true; } catch { alive = false; }
console.log(`1s after SIGKILL to nono: sandboxed child ${alive ? "STILL ALIVE (orphaned)" : "gone"}`);
if (alive) {
  console.log("ppid now:", execFileSync("/bin/ps", ["-o", "ppid=", "-p", String(catPid)]).toString().trim());
  fs.closeSync(keep); // EOF: does it exit now?
  await new Promise((r) => setTimeout(r, 500));
  try { process.kill(catPid, 0); console.log("still alive after EOF; killing"); process.kill(catPid, "SIGKILL"); } catch { console.log("exited on stdin EOF"); }
}
process.exit(0);
