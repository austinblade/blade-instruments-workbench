// Plain-browser check: headless system Chrome against a running Host.
// Usage: node scripts/verify-browser.ts   (expects .state/host.json and a live Host)
import { chromium } from "playwright-core"
import { openSync, readFileSync } from "node:fs"
import { spawn } from "node:child_process"
import WebSocket from "ws"

const rec = () => JSON.parse(readFileSync(new URL("../.state/host.json", import.meta.url), "utf8"))
const { port, token } = rec()
const base = `http://127.0.0.1:${port}`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const results: [string, boolean, string][] = []
const check = (name: string, ok: boolean, detail: unknown) => {
  results.push([name, ok, JSON.stringify(detail)])
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${JSON.stringify(detail)}`)
}

const browser = await chromium.launch({ channel: "chrome", headless: true })
const page = await browser.newPage()
const errors: string[] = []
page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && errors.push(`${m.type()}: ${m.text()}`))
page.on("pageerror", (e) => errors.push(`pageerror @ ${page.url()}: ${e.message}`))
const spike = () => page.evaluate(() => window.__spike as any)
const text = (id: string) => page.getByTestId(id).textContent()

// 1. deep link hard-load, token in the fragment
await page.goto(`${base}/sessions/abc#token=${token}`)
await page.waitForFunction(() => (window.__spike as any)?.status === "open" && (window.__spike as any).lastSeq > 0, null, { timeout: 5000 })
check("deep link renders the route", (await text("page")) === "session abc", await text("page"))
check("fragment token stripped from url", !page.url().includes("token"), page.url())
check("plain browser has no bridge", (await text("bridge")) === "no desktop bridge", await text("bridge"))
const s1 = await spike()
await sleep(2200)
const s2 = await spike()
check("ticks advance", s2.lastSeq >= s1.lastSeq + 2, { from: s1.lastSeq, to: s2.lastSeq })

// 2. client navigation: no document reload
await page.evaluate(() => ((window as any).__marker = 42))
await page.getByTestId("nav-xyz").click()
await page.waitForURL(`${base}/sessions/xyz`)
check("client nav renders", (await text("page")) === "session xyz", await text("page"))
check("client nav did not reload", (await page.evaluate(() => (window as any).__marker)) === 42, "marker kept")
await page.getByTestId("nav-home").click()
await page.waitForURL(`${base}/`)
check("client nav home", (await text("page")) === "home", await text("page"))
await page.goBack()
check("back button", (await text("page")) === "session xyz", await text("page"))

// 3. socket drop -> resume with replay, no gaps
const before = await spike()
const r = await fetch(`${base}/api/debug/drop?holdMs=3000`, { method: "POST", headers: { authorization: `Bearer ${token}` } })
await page.waitForFunction((n) => (window.__spike as any).opens > n && (window.__spike as any).status === "open", before.opens, { timeout: 10000 })
await sleep(1200)
const after = await spike()
check("drop + 3s outage: resumed same epoch with replay, no gaps", after.epoch === before.epoch && after.gaps === 0 && after.resets === before.resets && after.replayed >= 2,
  { dropped: await r.text(), opens: after.opens, epoch: after.epoch, replayed: after.replayed, gaps: after.gaps, log: after.log.slice(-4) })

// 4. Host restart (same port, same token, new epoch) -> page reconnects, resets (in-memory log is gone)
const oldPid = rec().pid
process.kill(oldPid, "SIGTERM")
await sleep(1500)
const logFd = openSync(new URL("../.state/host.log", import.meta.url), "a")
const child = spawn(process.execPath, ["host/server.ts"], { cwd: new URL("..", import.meta.url), detached: true, stdio: ["ignore", logFd, logFd] })
child.unref()
await page.waitForFunction((e) => (window.__spike as any).epoch !== e && (window.__spike as any).status === "open", after.epoch, { timeout: 10000 })
await sleep(1500)
const re = await spike()
check("host restart: same port, page reattached with reset to new epoch", rec().port === port && re.resets === after.resets + 1 && re.gaps === 0,
  { newPid: rec().pid, port: rec().port, epoch: re.epoch, seq: re.lastSeq, log: re.log.slice(-4) })

// 5. hard reload keeps resuming (position in localStorage, token in sessionStorage)
await page.reload()
await page.waitForFunction(() => (window.__spike as any)?.status === "open", null, { timeout: 5000 })
await sleep(500)
const rl = await spike()
check("reload resumes from stored position", rl.resets === 0 && rl.gaps === 0 && rl.replayed >= 0 && rl.log.some((l: string) => l.includes("resume")),
  { log: rl.log })

// 6. socket refusals
const tryWs = (q: string, origin?: string) => new Promise<string>((res) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/events${q}`, origin ? { origin } : {})
  ws.on("open", () => { ws.close(); res("open") })
  ws.on("unexpected-response", (_req, r) => res(String(r.statusCode)))
  ws.on("error", (e) => res(`error ${e.message}`))
})
check("ws without token refused", (await tryWs("")) === "401", await tryWs(""))
check("ws with wrong token refused", (await tryWs("?token=nope")) === "401", "401")
check("ws from foreign origin refused", (await tryWs(`?token=${token}`, "http://evil.example")) === "401", "401")
check("ws with token opens", (await tryWs(`?token=${token}`)) === "open", "open")

// 7. no token at all -> page says so
const p2 = await browser.newPage()
await p2.goto(`${base}/sessions/abc`)
await p2.waitForFunction(() => (window.__spike as any)?.status === "no-token")
check("no token -> no-token status", true, await p2.getByTestId("status").textContent())

// Connection errors while the Host is down/holding are expected and logged by Chrome itself.
const expected = (e: string) => /WebSocket connection to .* failed/.test(e)
check("no unexpected console errors/warnings", errors.filter((e) => !expected(e)).length === 0,
  { unexpected: errors.filter((e) => !expected(e)), expectedWsFailures: errors.filter(expected).length })
await browser.close()
const failed = results.filter((r) => !r[1]).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
