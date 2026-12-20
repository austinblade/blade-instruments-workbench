// Spike Host: plain Node (no Electron imports). Run with `node host/server.ts`
// (type stripping) or the Electron binary with ELECTRON_RUN_AS_NODE=1.
//
// - binds 127.0.0.1, preferring the port from the last host record, else a free one
// - serves web/dist/client with history fallback to the prerendered shell
// - issues (and keeps) a pairing token, writes .state/host.json {port, token, pid}
// - WS /api/events?token=&epoch=&since= : sequenced ticks every second, replayed
//   from an in-memory ring buffer; a reset when the epoch or gap is unknown.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto"
import { mkdirSync, readFileSync, renameSync, writeFileSync, statSync, createReadStream, existsSync } from "node:fs"
import { dirname, extname, join, normalize, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { WebSocketServer, type WebSocket } from "ws"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const CLIENT = join(ROOT, "web/dist/client")
const SHELL = join(CLIENT, "index.html")
const STATE = process.env.SPIKE_STATE_DIR ?? join(ROOT, ".state")
const RECORD = join(STATE, "host.json")
const BUFFER = 120 // ticks kept for replay

type HostRecord = { port: number; token: string; pid: number; epoch: string; startedAt: string; runtime: string }

const previous: Partial<HostRecord> = (() => {
  try { return JSON.parse(readFileSync(RECORD, "utf8")) } catch { return {} }
})()
// Pairing persists across Host restarts, so a paired Client stays paired.
const token = previous.token ?? randomBytes(24).toString("base64url")
const epoch = randomUUID().slice(0, 8) // this Host instance; the in-memory log dies with it
const runtime = process.versions.electron ? `electron-as-node ${process.versions.electron} (node ${process.versions.node})` : `node ${process.versions.node}`

const log = (...a: unknown[]) => console.log(new Date().toISOString(), `[host ${process.pid}]`, ...a)

const tokenOk = (given: string | null) => {
  if (!given) return false
  const a = Buffer.from(given), b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon",
}

function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string) {
  const file = normalize(join(CLIENT, decodeURIComponent(pathname)))
  if (file.startsWith(CLIENT + sep) && existsSync(file) && statSync(file).isFile()) {
    res.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    })
    return pipeFile(file, res)
  }
  // A missing asset is a 404, not the shell (a stale hashed chunk must fail loudly).
  if (pathname.startsWith("/assets/") || extname(pathname)) {
    res.writeHead(404).end("not found")
    return
  }
  // History fallback: every other path is a client route.
  if (!existsSync(SHELL)) return void res.writeHead(503).end("workbench not built")
  res.writeHead(200, { "content-type": TYPES[".html"], "cache-control": "no-cache" })
  pipeFile(SHELL, res)
}

// A read error (e.g. a rebuild deleting dist mid-request) must end one response,
// never the Host: an unhandled stream 'error' kills the process.
function pipeFile(file: string, res: ServerResponse) {
  createReadStream(file).on("error", (err) => {
    log(`read failed ${file}: ${err.message}`)
    res.destroy()
  }).pipe(res)
}

// Loopback-only Host: refuse a Host header that isn't us (DNS rebinding).
const hostHeaderOk = (req: IncomingMessage, port: number) =>
  req.headers.host === `127.0.0.1:${port}` || req.headers.host === `localhost:${port}`

const server = createServer((req, res) => {
  const port = (server.address() as { port: number }).port
  if (!hostHeaderOk(req, port)) return void res.writeHead(421).end("bad host")
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`)
  if (url.pathname === "/api/health") {
    res.writeHead(200, { "content-type": "application/json" })
    return void res.end(JSON.stringify({ ok: true, pid: process.pid, epoch, head: seq, runtime }))
  }
  if (url.pathname === "/api/debug/drop" && req.method === "POST") {
    if (!tokenOk(req.headers.authorization?.replace(/^Bearer /, "") ?? null)) return void res.writeHead(401).end()
    const n = wss.clients.size
    for (const c of wss.clients) c.terminate()
    // holdMs simulates an outage: refuse upgrades for a while, so ticks are missed.
    holdUntil = Date.now() + Number(url.searchParams.get("holdMs") ?? 0)
    log(`debug: dropped ${n} sockets, holding ${url.searchParams.get("holdMs") ?? 0}ms`)
    return void res.writeHead(200).end(String(n))
  }
  if (url.pathname.startsWith("/api/")) return void res.writeHead(404).end()
  if (req.method !== "GET" && req.method !== "HEAD") return void res.writeHead(405).end()
  serveStatic(req, res, url.pathname)
})

// --- the event log: sequenced ticks in a ring buffer ------------------------
type Tick = { type: "tick"; seq: number; at: string }
let seq = 0
let holdUntil = 0
const ring: Tick[] = []
const wss = new WebSocketServer({ noServer: true })

setInterval(() => {
  const tick: Tick = { type: "tick", seq: ++seq, at: new Date().toISOString() }
  ring.push(tick)
  if (ring.length > BUFFER) ring.shift()
  const data = JSON.stringify(tick)
  for (const c of wss.clients) if (c.readyState === c.OPEN) c.send(data)
}, 1000)

server.on("upgrade", (req, socket, head) => {
  const port = (server.address() as { port: number }).port
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`)
  const origin = req.headers.origin
  // A browser always stamps Origin on a WS handshake; only our own origin may attach.
  const originOk = !origin || origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`
  if (Date.now() < holdUntil) {
    socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n")
    return socket.destroy()
  }
  if (url.pathname !== "/api/events" || !hostHeaderOk(req, port) || !originOk || !tokenOk(url.searchParams.get("token"))) {
    log(`refused upgrade path=${url.pathname} origin=${origin} token=${url.searchParams.has("token") ? "bad" : "missing"}`)
    socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n")
    return socket.destroy()
  }
  wss.handleUpgrade(req, socket, head, (ws) => attach(ws, url.searchParams))
})

function attach(ws: WebSocket, q: URLSearchParams) {
  const theirEpoch = q.get("epoch")
  const since = Number(q.get("since") ?? NaN)
  const oldest = ring[0]?.seq ?? seq + 1
  let reason: string | null = null
  if (!theirEpoch) reason = "first attach"
  else if (theirEpoch !== epoch) reason = `unknown epoch ${theirEpoch} (Host restarted)`
  else if (!Number.isFinite(since) || since > seq) reason = `since ${since} ahead of head ${seq}`
  else if (since + 1 < oldest) reason = `since ${since} older than buffer (${oldest})`
  // Snapshot + live must be atomic: we're single-threaded and send synchronously.
  if (reason) {
    ws.send(JSON.stringify({ type: "hello", epoch, head: seq, reset: true, reason }))
    log(`attach: reset (${reason})`)
  } else {
    const missed = ring.filter((t) => t.seq > since)
    ws.send(JSON.stringify({ type: "hello", epoch, head: seq, reset: false, replay: missed.length }))
    for (const t of missed) ws.send(JSON.stringify(t))
    log(`attach: resume from ${since}, replayed ${missed.length}`)
  }
}

// --- listen, preferring the previous port so the Workbench origin is stable --
function listen(port: number) {
  server.once("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE" && port !== 0) {
      log(`port ${port} busy, taking a free one`)
      return listen(0)
    }
    throw err
  })
  server.listen(port, "127.0.0.1", () => {
    const actual = (server.address() as { port: number }).port
    const record: HostRecord = { port: actual, token, pid: process.pid, epoch, startedAt: new Date().toISOString(), runtime }
    mkdirSync(STATE, { recursive: true })
    writeFileSync(RECORD + ".tmp", JSON.stringify(record, null, 2), { mode: 0o600 })
    renameSync(RECORD + ".tmp", RECORD)
    log(`listening on http://127.0.0.1:${actual}/ epoch=${epoch} runtime=${runtime}`)
    log(`browser: http://127.0.0.1:${actual}/#token=${token}`)
  })
}
listen(Number(process.env.SPIKE_PORT ?? previous.port ?? 0))

process.on("uncaughtException", (err) => { log("uncaught, exiting", err); process.exit(1) })

for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"] as const) {
  // SIGHUP is ignored: a detached Host must not die with a terminal or a parent.
  process.on(sig, () => {
    if (sig === "SIGHUP") return log("ignoring SIGHUP")
    log(`${sig}: exiting`)
    process.exit(0)
  })
}
