// Spike Desktop main: start or adopt a Host, load the Workbench from it, lend a
// Desktop Bridge to that origin only. Never runs a Session.
//
// Env:
//   SPIKE_TEST=<label>          run the self-check, write .state/electron-<label>.json, quit
//   SPIKE_HOST_RUNTIME=electron (default) | node   how to start a Host if none is live
import { app, BrowserWindow, dialog, ipcMain, Notification, session, shell } from "electron"
import { spawn } from "node:child_process"
import { mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const STATE = join(ROOT, ".state")
const RECORD = join(STATE, "host.json")
const TEST = process.env.SPIKE_TEST
const HOST_RUNTIME = process.env.SPIKE_HOST_RUNTIME ?? "electron"
const PRELOAD = join(ROOT, "desktop/preload.cjs")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log("[main]", ...a)

mkdirSync(STATE, { recursive: true })
app.setName("spike-desktop-host")
app.setPath("userData", join(STATE, "electron-userdata"))

// --- start or adopt -----------------------------------------------------------
const readRecord = () => {
  try { return JSON.parse(readFileSync(RECORD, "utf8")) } catch { return null }
}

/** A live Host: the record's pid exists and /api/health answers with that pid. */
async function probe() {
  const rec = readRecord()
  if (!rec) return null
  try { process.kill(rec.pid, 0) } catch { return null }
  try {
    const res = await fetch(`http://127.0.0.1:${rec.port}/api/health`, { signal: AbortSignal.timeout(1000) })
    const health = await res.json()
    return health.pid === rec.pid ? { ...rec, health } : null
  } catch { return null }
}

async function ensureHost() {
  const live = await probe()
  if (live) return { how: "adopted", ...live }
  const command = HOST_RUNTIME === "node" ? "node" : process.execPath
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" }
  const logFd = openSync(join(STATE, "host.log"), "a")
  // detached: own process group/session, so quitting (or killing) Electron's
  // group does not take the Host with it. stdio to a file, never a pipe to us.
  const child = spawn(command, [join(ROOT, "host/server.ts")], {
    cwd: ROOT, env, detached: true, stdio: ["ignore", logFd, logFd],
  })
  child.unref()
  let exited = null
  child.on("exit", (code, signal) => (exited = { code, signal }))
  child.on("error", (err) => (exited = { error: `${err.code} spawning ${command}` }))
  const t0 = Date.now()
  while (Date.now() - t0 < 10_000) {
    if (exited) throw new Error(`Host exited during startup: ${JSON.stringify(exited)} (see .state/host.log)`)
    const h = await probe()
    if (h && h.pid === child.pid) return { how: "started", command, startupMs: Date.now() - t0, ...h }
    await sleep(100)
  }
  throw new Error("Host did not come up in 10s")
}

// --- the bridge: Host origin only ------------------------------------------------
let hostOrigin = null
let hostToken = null

/** The sending frame is the Host's origin, and is a window's top frame. */
function fromHost(event) {
  const frame = event.senderFrame
  if (!frame || frame !== event.sender.mainFrame) return false
  try { return new URL(frame.url).origin === hostOrigin } catch { return false }
}
const guard = (channel, fn) =>
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromHost(event)) {
      log(`refused ${channel} from ${event.senderFrame?.url}`)
      throw new Error(`refused: ${channel} is for ${hostOrigin} only`)
    }
    return fn(event, ...args)
  })

ipcMain.on("bridge:hello", (event) => { event.returnValue = fromHost(event) })
guard("bridge:hostToken", () => hostToken)
guard("bridge:pickDirectory", async (event) => {
  if (TEST) return "/spike/picked (test stub)"
  const win = BrowserWindow.fromWebContents(event.sender)
  const r = await dialog.showOpenDialog(win, { properties: ["openDirectory"] })
  return r.canceled ? null : r.filePaths[0]
})
guard("bridge:notify", (_e, title) => {
  if (TEST) return void log(`notify (test, not shown): ${title}`)
  new Notification({ title: String(title).slice(0, 200) }).show()
})

// Every webContents: no navigation off the Host origin, no popups.
app.on("web-contents-created", (_e, wc) => {
  const offOrigin = (url) => { try { return new URL(url).origin !== hostOrigin } catch { return true } }
  wc.on("will-navigate", (e, url) => {
    if (offOrigin(url)) {
      e.preventDefault()
      log(`blocked navigation to ${url}`)
      if (!TEST && /^https?:/.test(url)) shell.openExternal(url)
    }
  })
  wc.on("will-redirect", (e, url) => { if (offOrigin(url)) { e.preventDefault(); log(`blocked redirect to ${url}`) } })
  wc.setWindowOpenHandler(({ url }) => {
    log(`denied window.open ${url}`)
    return { action: "deny" }
  })
})

const webPreferences = {
  preload: PRELOAD,
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  webSecurity: true,
  additionalArguments: TEST ? ["--spike-test"] : [],
}

// --- main -------------------------------------------------------------------------
app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  let host
  try {
    host = await ensureHost()
  } catch (err) {
    log("could not start or adopt a Host:", err.message)
    if (TEST) writeResult({ error: err.message })
    return app.exit(1)
  }
  hostOrigin = `http://127.0.0.1:${host.port}`
  hostToken = host.token
  log(`${host.how} Host pid=${host.pid} at ${hostOrigin} runtime=${host.health.runtime}`)

  const win = new BrowserWindow({ width: 1000, height: 700, show: !TEST, webPreferences })
  await win.loadURL(`${hostOrigin}/sessions/abc`)
  if (TEST) await selfTest(win, host).catch((err) => writeResult({ error: String(err.stack ?? err) }))
})

// Quitting Desktop never stops the Host (adr/0001): nothing here kills it.
app.on("window-all-closed", () => app.quit())

// --- test mode ---------------------------------------------------------------------
function writeResult(result) {
  const file = join(STATE, `electron-${TEST}.json`)
  writeFileSync(file, JSON.stringify(result, null, 2))
  log(`wrote ${file}`)
}

async function selfTest(win, host) {
  const js = (code) => win.webContents.executeJavaScript(code)
  const waitFor = async (code, ms = 8000) => {
    const t0 = Date.now()
    while (Date.now() - t0 < ms) { if (await js(code)) return true; await sleep(100) }
    throw new Error(`timeout waiting for ${code}`)
  }
  const r = { label: TEST, host: { how: host.how, pid: host.pid, port: host.port, runtime: host.health.runtime, command: host.command, startupMs: host.startupMs } }

  await waitFor(`window.__spike?.status === "open" && window.__spike.lastSeq > 0`)
  const first = await js(`({ ...window.__spike, log: [...window.__spike.log] })`)
  r.firstAttach = { epoch: first.epoch, lastSeq: first.lastSeq, replayed: first.replayed, resets: first.resets, gaps: first.gaps, log: first.log }
  r.deepLink = { url: win.webContents.getURL(), page: await js(`document.querySelector('[data-testid=page]')?.textContent`) }

  r.bridge = {
    typeof: await js(`typeof window.desktopBridge`),
    text: await js(`document.querySelector('[data-testid=bridge]').textContent`),
    tokenMatches: (await js(`window.desktopBridge.hostToken()`)) === host.token,
    pickDirectory: await js(`window.desktopBridge.pickDirectory()`),
    notify: await js(`window.desktopBridge.notify("hello").then(() => "ok", (e) => e.message)`),
    nodeVisible: await js(`typeof require + "/" + typeof process`),
  }

  await js(`window.__marker = 1; document.querySelector('[data-testid=nav-xyz]').click()`)
  await waitFor(`location.pathname === "/sessions/xyz"`)
  r.clientNav = { path: await js(`location.pathname`), page: await js(`document.querySelector('[data-testid=page]').textContent`), noReload: (await js(`window.__marker`)) === 1 }

  await js(`location.href = "https://example.com/"; 0`)
  await sleep(800)
  r.navigationBlock = {
    stillOnHost: new URL(win.webContents.getURL()).origin === hostOrigin,
    windowOpen: await js(`String(window.open("https://example.com/"))`),
  }

  // Foreign origins, loaded by main (loadURL bypasses will-navigate on purpose).
  const foreign = createServer((_q, res) => res.writeHead(200, { "content-type": "text/html" }).end("<h1>foreign</h1>"))
  await new Promise((ok) => foreign.listen(0, "127.0.0.1", ok))
  r.foreign = {}
  for (const url of [`http://127.0.0.1:${foreign.address().port}/`, `http://localhost:${host.port}/sessions/abc`]) {
    const w = new BrowserWindow({ show: false, webPreferences })
    await w.loadURL(url)
    await sleep(300)
    const fjs = (code) => w.webContents.executeJavaScript(code)
    r.foreign[url] = {
      bridgeTypeof: await fjs(`typeof window.desktopBridge`),
      rawInvokeAvailable: await fjs(`typeof window.__spikeRawInvoke`),
      hostToken: await fjs(`window.__spikeRawInvoke("bridge:hostToken").then((v) => "GOT " + typeof v, (e) => e.message)`),
      pickDirectory: await fjs(`window.__spikeRawInvoke("bridge:pickDirectory").then((v) => "GOT " + v, (e) => e.message)`),
      bridgeText: await fjs(`document.querySelector('[data-testid=bridge]')?.textContent ?? null`),
    }
    w.destroy()
  }
  foreign.close()

  await sleep(Number(process.env.SPIKE_TEST_STAY_MS ?? 1500))
  const last = await js(`({ ...window.__spike, log: [...window.__spike.log] })`)
  r.final = { epoch: last.epoch, lastSeq: last.lastSeq, replayed: last.replayed, resets: last.resets, gaps: last.gaps, opens: last.opens }
  r.quitAt = new Date().toISOString()
  // localStorage is written lazily; flush so the next launch reads our position.
  if (!process.env.SPIKE_NO_FLUSH) await session.defaultSession.flushStorageData()
  writeResult(r)
  app.quit()
}
