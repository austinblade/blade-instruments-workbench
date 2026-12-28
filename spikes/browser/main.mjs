// Throwaway: can an Agent read, act on and screenshot a page nobody is looking at?
import { app, BrowserWindow, WebContentsView, session } from "electron"
import { createServer } from "node:http"
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

app.setPath("userData", mkdtempSync(join(tmpdir(), "spike-browser-")))
const OUT = join(import.meta.dirname, ".state")
mkdirSync(OUT, { recursive: true })
const results = {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const limit = (p, ms = 5000) =>
  Promise.race([p, sleep(ms).then(() => { throw new Error(`timed out ${ms}ms`) })])
const attempt = async (fn, ms) => {
  const t = Date.now()
  try { return { ok: true, value: await limit(fn(), ms), ms: Date.now() - t } }
  catch (e) { return { ok: false, error: String(e.message ?? e), ms: Date.now() - t } }
}

const PAGE = (inner) => `<!doctype html><title>Spike</title><style>body{margin:0;background:#c0ffee;font:16px sans-serif}</style>
<button id=b>Save</button><input aria-label=Name id=i><select aria-label=Size id=s><option>S<option>M</select>
<div id=host></div><div style="position:relative;width:120px;height:30px"><button id=under>Covered</button><div id=over style="position:absolute;inset:0;background:#fff"></div></div>
${inner}<div style="height:3000px"></div><button id=far>Far</button>
<script>window.log=[];window.frames_=0;const on=(el,n)=>el.addEventListener('click',e=>log.push([n,e.isTrusted]));
on(b,'save');on(far,'far');on(under,'under');on(over,'over');i.addEventListener('input',e=>log.push(['input',e.isTrusted,i.value]));
const r=host.attachShadow({mode:'closed'});r.innerHTML='<button>Shadow</button>';on(r.firstChild,'shadow');
(function f(){frames_++;requestAnimationFrame(f)})();</script>`
const FRAME = `<button onclick="document.title='x';parent.postMessage(['frame',event.isTrusted],'*')">Framed</button>`

function serve(handler) {
  return new Promise((done) => {
    const s = createServer(handler)
    s.listen(0, "127.0.0.1", () => done(s.address().port))
  })
}

async function probe(name, place, awake) {
  const r = (results[name] = {})
  const win = new BrowserWindow({ width: 1000, height: 700, show: false })
  const view = new WebContentsView({ webPreferences: {
    partition: "persist:spike", sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } })
  const wc = view.webContents
  await place(win, view)
  await wc.loadURL(origin)
  const js = (c) => wc.executeJavaScript(c)
  await js(`addEventListener('message',e=>log.push(e.data))`)
  wc.debugger.attach("1.3")
  const cdp = (m, p, s) => wc.debugger.sendCommand(m, p, s)
  const children = []
  wc.debugger.on("message", (_e, m, p) => { if (m === "Target.attachedToTarget") children.push(p) })
  await cdp("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true })
  for (const d of ["DOM", "Page", "Accessibility"]) await cdp(d + ".enable")
  await awake?.(cdp, wc)
  await sleep(500)
  r.viewport = await js("[innerWidth,innerHeight,document.visibilityState,document.hasFocus()]")
  const f0 = await js("frames_"); await sleep(1000)
  r.rafPerSecond = (await js("frames_")) - f0
  const ax = await attempt(() => cdp("Accessibility.getFullAXTree"))
  const nodes = (ax.value?.nodes ?? []).filter((n) => !n.ignored && ["button", "textbox", "combobox", "link"].includes(n.role?.value))
  r.controls = nodes.map((n) => `${n.role.value} ${n.name?.value}`)
  r.axMs = ax.ms
  r.oopif = children.map((c) => c.targetInfo.type)
  const click = async (label, s, list = nodes) => {
    const n = list.find((n) => n.name?.value === label)
    if (!n) throw new Error("not in tree")
    const id = { backendNodeId: n.backendDOMNodeId }
    await cdp("DOM.scrollIntoViewIfNeeded", id, s)
    const { model } = await cdp("DOM.getBoxModel", id, s)
    const q = model.content, x = (q[0] + q[4]) / 2, y = (q[1] + q[5]) / 2
    const hit = await cdp("DOM.getNodeForLocation", { x: Math.round(x), y: Math.round(y), ignorePointerEventsNone: true }, s).catch((e) => e.message)
    if (label === "Covered") return { target: n.backendDOMNodeId, hit: hit.backendNodeId }
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
      await cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }, s)
  }
  r.click = await attempt(() => click("Save"))
  r.clickShadow = await attempt(() => click("Shadow"))
  r.covered = await attempt(() => click("Covered"))
  r.type = await attempt(async () => { await click("Name"); await cdp("Input.insertText", { text: "Ada" }) })
  r.frame = await attempt(async () => {
    const s = children.find((c) => c.targetInfo.type === "iframe")?.sessionId
    await cdp("DOM.enable", {}, s); await cdp("Accessibility.enable", {}, s)
    const t = await cdp("Accessibility.getFullAXTree", {}, s)
    await click("Framed", s, t.nodes)
  })
  await sleep(200)
  const shot = async (kind, fn) => {
    const a = await attempt(fn)
    if (a.ok) { writeFileSync(join(OUT, `${name}-${kind}.png`), a.value); a.value = a.value.length }
    r[kind] = a
  }
  await shot("capturePage", async () => (await wc.capturePage()).toPNG())
  await shot("cdpShot", async () => Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64"))
  r.clickFar = await attempt(() => click("Far"))
  await sleep(200)
  r.log = await js("log")
  // A dialog must not freeze the page: answer it over CDP.
  const dialogs = []
  wc.debugger.on("message", (_e, m, p) => { if (m === "Page.javascriptDialogOpening") { dialogs.push(p.type); cdp("Page.handleJavaScriptDialog", { accept: false }).catch(() => {}) } })
  r.dialog = await attempt(async () => [await js("confirm('Delete?')"), dialogs])
  // A stale control: gone from the page since it was read.
  await js("b.remove()")
  r.stale = await attempt(() => click("Save"))
  r.windowFocused = win.isFocused()
  wc.close(); win.destroy()
}

const fill = (v) => v.setBounds({ x: 0, y: 0, width: 1000, height: 700 })
let origin
app.on("window-all-closed", () => {})
app.whenReady().then(async () => {
  const framePort = await serve((_q, s) => { s.setHeader("content-type", "text/html"); s.end(FRAME) })
  const port = await serve((_q, s) => { s.setHeader("content-type", "text/html"); s.end(PAGE(`<iframe src="http://localhost:${framePort}/" width=200 height=60></iframe>`)) })
  origin = `http://127.0.0.1:${port}/`
  const part = session.fromPartition("persist:spike")
  part.setPermissionRequestHandler((_w, _p, done) => done(false))
  const add = (w, v) => { w.contentView.addChildView(v); fill(v) }
  const hidden = (w, v) => { add(w, v); v.setVisible(false); w.showInactive() }
  const minimized = async (w, v) => { add(w, v); w.showInactive(); w.minimize(); await sleep(800) }
  const focus = (cdp) => cdp("Emulation.setFocusEmulationEnabled", { enabled: true })
  const cast = async (cdp, wc) => {
    wc.debugger.on("message", (_e, m, p) => { if (m === "Page.screencastFrame") cdp("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {}) })
    await cdp("Page.startScreencast", { format: "jpeg", quality: 1, maxWidth: 16, maxHeight: 16 })
  }
  const both = async (c, w) => { await focus(c); await cast(c, w) }
  const parking = (_w, v) => {
    const lot = new BrowserWindow({ width: 1000, height: 700, x: 0, y: 0, frame: false, show: false, focusable: false, skipTaskbar: true, hasShadow: false, transparent: true, opacity: 0 })
    lot.setIgnoreMouseEvents(true); add(lot, v); lot.showInactive(); lot.setOpacity(0)
  }
  const cases = {
    shown: [(w, v) => { add(w, v); w.showInactive() }],
    "view-hidden": [hidden],
    "view-hidden+focus": [hidden, focus],
    "view-hidden+cast": [hidden, cast],
    "view-hidden+both": [hidden, both],
    "window-hidden+cast": [add, cast],
    "window-hidden+both": [add, both],
    "window-minimized+cast": [minimized, cast],
    "window-minimized+both": [minimized, both],
    "beneath": [(w, v) => { add(w, v); const top = new WebContentsView(); add(w, top); top.webContents.loadURL("data:text/html,top"); w.showInactive() }],
    "parking-window": [parking],
  }
  const only = process.env.ONLY
  for (const [name, [place, awake]] of Object.entries(cases)) if (!only || name.endsWith(only)) await probe(name, place, awake)
  writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 2))
  for (const [n, r] of Object.entries(results)) {
    const mark = (x) => (x.ok ? "ok" : "FAIL") + ` ${x.ms}ms`
    console.log(n.padEnd(24), r.viewport[2], "focus", r.viewport[3], "raf", r.rafPerSecond, "| click", mark(r.click), "| shadow", mark(r.clickShadow), "| type", mark(r.type), "| frame", mark(r.frame), "| far", mark(r.clickFar), "| capture", mark(r.capturePage), "| cdp", mark(r.cdpShot), "| landed", r.log.map((l) => l[0]).join(","), "| dialog", JSON.stringify(r.dialog.value ?? r.dialog.error), "| stale", r.stale.error, "| took focus", r.windowFocused)
  }
  app.exit(0)
}).catch((e) => { console.error(e); app.exit(1) })
