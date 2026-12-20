#!/usr/bin/env bash
# Electron end to end: no Host -> launch 1 starts one (Electron as Node) ->
# quit -> Host still alive -> launch 2 adopts it and the page resumes.
# Leaves the Host running; `pnpm host:stop` (or kill the pid in .state/host.json) after.
set -euo pipefail
cd "$(dirname "$0")/.."
EBIN=$(node -p 'require("electron")')
pid() { node -p 'require("./.state/host.json").pid' 2>/dev/null || true; }

if [ -n "$(pid)" ] && kill -0 "$(pid)" 2>/dev/null; then kill "$(pid)"; sleep 1; fi
rm -rf .state/electron-userdata .state/electron-*.json

echo "== launch 1 (no Host running)"
SPIKE_TEST=launch1 "$EBIN" . 2>&1 | grep '^\[main\]'
echo "== Electron quit; Electron processes from this spike: $(pgrep -f "$EBIN \.$" | wc -l | tr -d ' ')"
echo "== Host after quit:"; curl -sf "http://127.0.0.1:$(node -p 'require("./.state/host.json").port')/api/health"; echo
sleep "${GAP_SECONDS:-5}"
echo "== launch 2"
SPIKE_TEST=launch2 "$EBIN" . 2>&1 | grep '^\[main\]'

node -e '
const a = require("./.state/electron-launch1.json"), b = require("./.state/electron-launch2.json")
const checks = {
  "launch1 started the Host": a.host.how === "started",
  "launch1 deep link": a.deepLink.page === "session abc",
  "launch1 bridge present + token delivered": a.bridge.typeof === "object" && a.bridge.tokenMatches,
  "launch1 no node in page": a.bridge.nodeVisible === "undefined/undefined",
  "launch1 client nav": a.clientNav.noReload && a.clientNav.page === "session xyz",
  "launch1 off-origin navigation blocked": a.navigationBlock.stillOnHost && a.navigationBlock.windowOpen === "null",
  "launch1 foreign origins: no bridge, ipc refused": Object.values(a.foreign).every((f) => f.bridgeTypeof === "undefined" && /refused/.test(f.hostToken) && /refused/.test(f.pickDirectory)),
  "launch2 adopted the same Host": b.host.how === "adopted" && b.host.pid === a.host.pid,
  "launch2 resumed from launch1 position with replay": b.firstAttach.epoch === a.final.epoch && b.firstAttach.resets === 0 && b.firstAttach.replayed > 0 && b.firstAttach.log.some((l) => l.includes(`from ${a.final.lastSeq},`)),
  "no gaps across both": a.final.gaps === 0 && b.final.gaps === 0,
}
for (const [k, v] of Object.entries(checks)) console.log(v ? "PASS" : "FAIL", k)
console.log("launch1 final:", JSON.stringify(a.final))
console.log("launch2 first attach:", JSON.stringify(b.firstAttach))
process.exit(Object.values(checks).every(Boolean) ? 0 : 1)
'
