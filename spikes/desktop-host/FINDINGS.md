# Spike: Electron loads the Start SPA from a plain Node Host

Throwaway. It proves the process shape in adr/0001 and adr/0002: a headless
Node **Host** serves a TanStack Start SPA build and a WebSocket, and Electron
loads the Workbench from the Host's URL through a locked-down preload.

macOS (Darwin 27.2), Node 26.14, pnpm 10.33, Electron 45.8.2 (Node 24.24
inside), @tanstack/react-start 1.170.1, @tanstack/react-router 1.171.0,
React 19.3.1, Vite 8.4.4, ws 8.23.4.

## Run it

```sh
pnpm install --ignore-workspace
pnpm build                  # web/dist/client: prerendered shell + chunks
pnpm host                   # node host/server.ts; prints a #token= browser URL
pnpm desktop                # electron . (starts or adopts the Host)
pnpm verify:browser         # headless system Chrome vs a running Host (17 checks)
pnpm verify:desktop         # Electron launch → quit → relaunch (10 checks)
pnpm host:stop
```

- `host/server.ts`: `node:http` + `ws`, no Electron imports. It binds
  127.0.0.1, preferring the last port, and serves `web/dist/client` with a
  history fallback. It writes `.state/host.json` `{port, token, pid, epoch}`
  (mode 0600). `WS /api/events?token=&epoch=&since=` streams a tick every
  second from a 120-entry ring buffer.
- `desktop/main.mjs`: starts or adopts the Host, loads
  `http://127.0.0.1:<port>/`, and guards IPC and navigation by origin.
  `SPIKE_TEST=<label>` runs a self-check, writes
  `.state/electron-<label>.json` and quits.
- `desktop/preload.cjs`: a sandboxed preload. It exposes `desktopBridge`
  only when main confirms the frame is the Host origin.
- `web/`: Start in SPA mode. Routes: `/` and `/sessions/$id` under a
  pathless `_app` layout, plus an `_app/$` splat.

## 1. Does the SPA build, served by a plain Node Host, handle deep links and client navigation?

**Yes, with two shell rules that must go into the real Workbench.**
Confidence: high.

Evidence (`pnpm verify:browser`, 17/17, headless Chrome):

- A hard load of `/sessions/abc#token=…` renders "session abc".
  `/sessions/abc/`, `/nope` (splat, "not found") and `/` work too.
  A missing `/assets/x.js` returns 404, not the shell.
- Client navigation works: clicking the links and pressing back renders
  without a document reload (a `window.__marker` survives).
- The final run has no console errors or warnings, apart from Chrome's own
  "WebSocket connection failed" lines while the Host is down on purpose.

What it took:

- **Build from inside `web/`.** `vite build web` fails during prerender
  with "Could not resolve entry for router". Start's prerender preview server
  re-resolves the config from the cwd, not from the root argument. The
  monorepo's `apps/web` build must run with `apps/web` as its cwd. pnpm
  `--filter` already does that.
- **The root route renders *into* the prerendered shell, so it must not
  depend on the location.** At first the nav (active `Link`s) and status
  lived in the root `component`. That gave React #418 at `/` (the shell is
  prerendered at `spa.maskPath` = `/`), and attribute mismatches elsewhere
  that React never patches. The fix is to keep the frame in a pathless
  `_app` layout. This matches pi-crust. It also means no root
  `notFoundComponent`: use a splat route (pi-crust notes the same,
  TanStack/router#8473).
- **Even with a bare root, every *warm* reload hit #418.** When chunks are
  in cache, the router resolves the matched routes' lazy chunks before
  `hydrateRoot`. It renders content where the shell has an empty
  `<Suspense>`. A cold first load usually wins the race, so the bug is
  intermittent and easy to miss: 10 out of 10 warm reloads failed before
  the fix, 0 after. The fix is
  `component: () => <ClientOnly fallback={null}><Outlet/></ClientOnly>` in
  `__root.tsx`. An SPA shell has nothing below the root to hydrate anyway.
  I also tried `maskPath` pointing at a dummy route. It was unnecessary once
  the root was bare, so I dropped it. A real `maskPath` must resolve to a
  200: prerender fails on a 404, and a leading-`_` filename is pathless.
- **Basepath / #8936:** not encountered. The Workbench is served over
  `http://127.0.0.1:<port>/` at the root, so no custom scheme and no
  basepath. That is exactly why adr/0002 avoids #8936. Not tested: serving
  under a subpath (e.g. behind a reverse proxy at `/wb/`).
- **Host robustness bug found:** an unhandled `ReadStream` `error`
  (`index.html` missing during a rebuild) crashed the Host. Every file pipe
  now handles errors, and a missing shell returns 503. The real Host needs
  this, plus a crash log. The first lost Host died silently because its
  stdio was `ignore`. Spawned Hosts now log to `.state/host.log`.

## 2. Does Electron load it, with the bridge working only for the Host origin?

**Yes.** Confidence: high for the mechanism. The native UI was stubbed in
test mode.

Evidence (`pnpm verify:desktop`, `.state/electron-launch1.json`):

- Deep link `/sessions/abc` → "session abc". Client nav to `/sessions/xyz`
  works without a reload.
- On the Host origin: `typeof desktopBridge === "object"`, and
  `hostToken()` equals the record's token. `pickDirectory()` and
  `notify()` round-trip through IPC. `typeof require/process` in the page
  is `undefined/undefined`.
- On a foreign origin `http://127.0.0.1:<other port>/` and on
  **`http://localhost:<host port>/`** (same server, different origin):
  `desktopBridge` is undefined. A deliberately exposed raw
  `ipcRenderer.invoke` (test-only `--spike-test`) gets
  `refused: bridge:hostToken is for http://127.0.0.1:57927 only` for every
  channel. So the main-side check holds even if a preload bug exposed IPC.
- `location.href = "https://example.com/"` is blocked by `will-navigate`,
  so the window stays on the Host. `window.open` returns `null` (denied).
  `will-redirect` is guarded too, and permission requests are denied.

How the token reaches the page:

- In Electron, the preload `sendSync("bridge:hello")` asks main whether this
  frame (top frame, exact origin) is the Host. Only then does it expose the
  bridge. `hostToken()` is an `invoke` that main re-checks.
- In a plain browser, the token comes from a `#token=` fragment. The
  fragment is never sent to the server. The page moves it into
  `sessionStorage` and strips it from the URL.

Not verified: the real `dialog.showOpenDialog` and `Notification` UI. Test
mode stubs both, and the windows were `show: false`. The code paths are
there for `pnpm desktop`.

Implication: "the paired Host's origin" in adr/0002 must be one exact
origin. `localhost` and `127.0.0.1` count as different origins. Desktop
should always load `127.0.0.1` (or whatever it pairs with) and compare
exactly.

## 3. Quit Electron: does the Host keep running, and does a relaunch adopt it and resume?

**Yes.** Confidence: high.

Evidence (`pnpm verify:desktop`, 10/10):

```
== launch 1 (no Host running)
[main] started Host pid=72062 at http://127.0.0.1:57927 runtime=electron-as-node 45.8.2 (node 24.24.0)
== Electron quit; Electron processes from this spike: 0
== Host after quit:
{"ok":true,"pid":72062,"epoch":"f7a11e74","head":4,...}
== launch 2
[main] adopted Host pid=72062 at http://127.0.0.1:57927 ...
launch1 final: {"epoch":"f7a11e74","lastSeq":4,"replayed":0,"resets":1,"gaps":0}
launch2 first attach: {"epoch":"f7a11e74","lastSeq":9,"replayed":5,"resets":0,"gaps":0,
  "log":["restored position f7a11e74:4","socket open","hello: resume f7a11e74 from 4, replaying 5"]}
```

- `spawn(..., { detached: true, stdio: [ignore, logfd, logfd] }).unref()`
  gives the Host its own process group (`PGID == PID`), reparented to
  launchd (`PPID 1`) after quit.
- **It also survives `kill -9` of Electron's main process.** Host 71214
  kept answering `/api/health`. No Electron helpers were left behind.
- Adoption works: read `host.json`, `kill(pid, 0)`, then `/api/health`
  must answer with the same pid. That guards against a stale record and
  against pid reuse.
- Resume works: the page keeps `{epoch, seq}` in `localStorage`, and the
  Host replays `since+1..head`. A plain-browser test drops the socket and
  refuses reconnects for 3 s: it resumes with `replaying 4`, 0 gaps.
- **A Host restart is a reset, not a resume.** The buffer is in memory, so
  the new Host has a new `epoch`. The page attaches with the old one and
  gets `hello reset (unknown epoch …)`, then starts fresh, with 0 gaps
  within the new epoch.
- The Host prefers its previous port and keeps its token, so the
  Workbench's origin (and its `localStorage`) and pairing survive a
  restart. If the port is taken, the Host falls back to a free one, and the
  origin changes. The real design needs an answer for that.
- `localStorage` persisted across a graceful quit even without
  `session.flushStorageData()` (3 out of 3 runs). The flush stays in the
  code for crash-safety.

## 4. Can the Host run on the Electron binary (`ELECTRON_RUN_AS_NODE`), or does it need system node?

**`ELECTRON_RUN_AS_NODE=1` works, and it is the more robust choice for a
GUI-launched app.** Confidence: high in dev; a packaged build is not yet
verified.

- `spawn(process.execPath, ["host/server.ts"], { env: { ELECTRON_RUN_AS_NODE: "1" } })`
  runs the Host on Electron's Node 24.24. Startup to healthy took about
  110 ms. **Type stripping works there**: the Host is a `.ts` file, run
  directly. `ws` resolves from `node_modules` normally.
- The Electron-as-node Host is not registered as an app: `lsappinfo` does
  not know its pid, so it gets no Dock icon. RSS is about 95 MB.
- **System `node` fails the way a Finder launch would.** With the shell's
  PATH, `SPIKE_HOST_RUNTIME=node` worked (Node 26.14). With a launchd-style
  `PATH=/usr/bin:/bin:/usr/sbin:/sbin` it failed with `ENOENT spawning node`.
  Under that same PATH, Electron-as-node worked. This is the same lesson the
  `~/.pi` app learned (`lib/shell-path.js`).
- Not verified, and these are risks for packaging:
  - the **`RunAsNode` fuse** (`@electron/fuses`). Hardening guides disable
    it, and doing so would break this. We must leave it on, and accept that
    any local process can then run our signed binary as Node.
  - code signing and notarization of a Host running from the app bundle;
  - what an auto-update does to a running Host from the old bundle. The old
    Host keeps running the old code, so Desktop must compare the Host's
    version on adopt and restart it.
  - Windows and Linux.

## 5. Does the Host URL work in a plain browser?

**Yes.** Confidence: high (headless Chrome via `playwright-core`
`channel: "chrome"`, plus curl).

- curl: `/`, `/sessions/abc` and `/sessions/abc/` return 200 `text/html`
  (the shell). Assets return 200 `text/javascript`. A missing asset is 404.
  `Host: evil.com` gets 421.
- Headless Chrome: everything in §1, plus "no desktop bridge" shown. With
  no token the page shows `no-token`. WebSocket without a token, with a
  wrong token, or with `Origin: http://evil.example` gets 401. With the
  token it opens.

## Implications

**adr/0001 (Host and Clients):** the shape holds.

- **Sequence + resume** is cheap and works. The open design point is what
  "fresh state" means: here it is the head seq under a new epoch. The real
  Event Log needs an **epoch** (or Host-instance id) next to the Sequence.
  Otherwise a restarted in-memory Host hands out seq 1, 2, … that collide
  with what a Client already saw. That is a concrete answer to plan.md's
  Event Log question: in memory with an epoch is fine. "Persisted" decides
  only whether a Host restart is a resume or a reset.
- **Pairing:** a loopback Host needs `Host`-header and WS `Origin` checks
  as well as the token. The token should persist across Host restarts.
  The `#fragment` hand-off is a workable browser pairing UX for a loopback
  Host.

**adr/0002 (Electron, served Workbench):** the shape holds.

- Add the two SPA-shell rules from §1 to the Workbench's own docs or ADR:
  a location-agnostic root, and a `ClientOnly` outlet. Also: build from
  the app's own cwd, and use a splat rather than a root `notFoundComponent`.
- Spell out "the paired Host's origin" as an *exact* origin, checked in
  main on every IPC call **and** in the preload before exposing. Also
  block `will-navigate`/`will-redirect` off-origin, and deny popups and
  permissions.

**plan.md, Packaging the Host:** run it on Electron's binary with
`ELECTRON_RUN_AS_NODE` on the desktop. It works, needs no bundled Node, is
immune to GUI PATH, and runs `.ts` via type stripping. Keep plain `node`
for servers. Remaining work:

- keep the RunAsNode fuse on;
- pin the Host's code to Electron's Node major (24 here, not 26);
- version handshake on adopt.

**plan.md, Keeping the Host alive:** a detached child already outlives
Desktop, even past `kill -9`. "Only while Desktop runs" is therefore not
the default you get. Stopping the Host is a decision someone has to code
(an idle policy, or a Quit-and-stop command). A launchd agent is needed
only for surviving logout/reboot, or for starting without Desktop. Start
without one.

## Not done / caveats

- Not typechecked: no `tsc` was added, Vite does not typecheck, and the
  Host relies on erasable TS only.
- One platform (macOS). Windows/Linux detach semantics differ:
  `detached` on Windows opens a console unless `windowsHide` is set.
- No single-instance lock, no Connections list, no remote Host.
- The `/api/debug/drop` endpoint is spike-only.
