import type { IncomingMessage, Server } from "node:http"
import type { AddressInfo } from "node:net"
import type { Duplex } from "node:stream"

import type { HostEndpoint } from "@workbench/host-api"
import { WebSocketServer } from "ws"

import { isToken } from "@workbench/local-host"

/** Where a Client reaches the Host API: `ws://<host>/api/host?token=`. */
export const HOST_API_PATH = "/api/host"

/** The names this loopback Host answers to; anything else is DNS rebinding. */
export const loopback = (port: number) => [
  `127.0.0.1:${port}`,
  `localhost:${port}`,
]

/**
 * Serve the Host API over WebSocket on `server`. A connection must name this
 * Host in its Host header, come from no page or from this Host's own origin,
 * and present the Pairing token (adr/0001).
 */
export function serveHostApi(
  server: Server,
  endpoint: HostEndpoint,
  token: string
) {
  const sockets = new WebSocketServer({ noServer: true })
  server.on("upgrade", (req, socket, head) => {
    const { port } = server.address() as AddressInfo
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`)
    const refusal =
      url.pathname !== HOST_API_PATH
        ? "404 Not Found"
        : !trusted(req, port)
          ? "403 Forbidden"
          : !isToken(url.searchParams.get("token"), token)
            ? "401 Unauthorized"
            : undefined
    if (refusal) return refuse(socket, refusal)
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const connection = endpoint.connect((message) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message))
      })
      ws.on("message", (data) => {
        let parsed: unknown
        try {
          parsed = JSON.parse(String(data))
        } catch {
          return
        }
        connection.receive(parsed as never)
      })
      ws.on("close", () => connection.close())
    })
  })
  return sockets
}

/** The Host header names this Host, and the Origin, if any, is its own. */
function trusted(req: IncomingMessage, port: number) {
  const names = loopback(port)
  const origin = req.headers.origin
  return (
    names.includes(req.headers.host ?? "") &&
    (origin === undefined || names.some((name) => origin === `http://${name}`))
  )
}

function refuse(socket: Duplex, status: string) {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`)
}
