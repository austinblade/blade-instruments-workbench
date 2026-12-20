import { createServer, type IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"
import { resolve } from "node:path"

import type { HostEndpoint } from "@workbench/host-api"

import { serveWorkbench } from "./static.ts"
import { loopback, serveHostApi } from "./websocket.ts"

export type HostOptions = {
  /** The built Workbench: apps/web's dist/client. */
  webDir: string
  /** The Host API, and the Pairing token a Client must present to use it. */
  api?: { endpoint: HostEndpoint; token: string }
}

/**
 * The Host's HTTP server: `/health`, the built Workbench with a history
 * fallback, and the Host API over WebSocket.
 */
export function createHostServer({ webDir, api }: HostOptions) {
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
      return void res.end(JSON.stringify({ ok: true }))
    }
    serveWorkbench(root, pathname, res)
  })
  if (api) serveHostApi(server, api.endpoint, api.token)
  return server
}

const fromLoopback = (req: IncomingMessage, port: number) =>
  loopback(port).includes(req.headers.host ?? "")
