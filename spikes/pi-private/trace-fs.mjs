// Spike-only preload (`node --import ./trace-fs.mjs`): report every filesystem
// path the child touches under $HOME that is outside the paths it was given
// (SPIKE_TRACE_ALLOW, colon-separated). One `[fs-trace] <op> <path>` line on
// stderr per distinct (op, path). This is how the spike shows pi never reads
// ~/.pi — mtimes only prove it never *writes* there.
import fs from "node:fs";
import { homedir } from "node:os";
import { syncBuiltinESMExports } from "node:module";
import { resolve } from "node:path";

const home = homedir();
const allow = (process.env.SPIKE_TRACE_ALLOW ?? "").split(":").filter(Boolean);
const seen = new Set();
function note(op, p) {
	if (typeof p !== "string" && !(p instanceof URL)) return;
	const abs = resolve(p instanceof URL ? p.pathname : p);
	if (!abs.startsWith(home + "/") && abs !== home) return;
	if (allow.some((a) => abs === a || abs.startsWith(a + "/"))) return;
	const key = `${op} ${abs}`;
	if (seen.has(key)) return;
	seen.add(key);
	process.stderr.write(`[fs-trace] ${key}\n`);
}

const sync = ["openSync", "readFileSync", "writeFileSync", "statSync", "lstatSync", "existsSync", "readdirSync", "accessSync", "realpathSync", "mkdirSync", "opendirSync"];
const cb = ["open", "readFile", "writeFile", "stat", "lstat", "readdir", "access", "realpath", "mkdir", "opendir", "watch"];
for (const name of [...sync, ...cb]) {
	const orig = fs[name];
	if (typeof orig !== "function") continue;
	const wrapped = function (p, ...rest) {
		note(name, p);
		return orig.call(this, p, ...rest);
	};
	Object.assign(wrapped, orig);
	fs[name] = wrapped;
}
for (const name of ["open", "readFile", "writeFile", "stat", "lstat", "readdir", "access", "realpath", "mkdir", "opendir"]) {
	const orig = fs.promises[name];
	if (typeof orig !== "function") continue;
	fs.promises[name] = function (p, ...rest) {
		note(`promises.${name}`, p);
		return orig.call(this, p, ...rest);
	};
}
syncBuiltinESMExports();
