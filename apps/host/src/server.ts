import { createServer, type IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"
import { resolve } from "node:path"

import { serveWorkbench } from "./static.ts"
import { loopback } from "./websocket.ts"

export type HostOptions = {
  /** The built Workbench: apps/web's dist/client. */
  webDir: string
  /** The Version this Host reports (CONTEXT.md). */
  version: string
}

/**
 * The Host's HTTP server: `/health`, and the built Workbench with a history
 * fallback. The Host API rides on it (websocket.ts).
 *
 * `/health` answers with the Host's pid and Version, which is how Desktop
 * decides whether to adopt it (adr/0001). Neither is a secret, and only
 * loopback is answered.
 */
export function createHostServer({ webDir, version }: HostOptions) {
  const root = resolve(webDir)
  const server = createServer((req, res) => {
    const { port } = server.address() as AddressInfo
    // Loopback only: a Host header that isn't ours is DNS rebinding.
    if (!fromLoopback(req, port)) return void res.writeHead(421).end()
    const { pathname } = new URL(req.url ?? "/", `http://127.0.0.1:${port}`)
    if (req.method !== "GET" && req.method !== "HEAD")
      return void res.writeHead(405).end()
    if (pathname === "/health") {
      res.writeHead(200, { "content-type": "application/json" })
      return void res.end(
        JSON.stringify({ ok: true, pid: process.pid, version })
      )
    }
    serveWorkbench(root, pathname, res)
  })
  return server
}

const fromLoopback = (req: IncomingMessage, port: number) =>
  loopback(port).includes(req.headers.host ?? "")
