import { mkdtempSync, rmSync } from "node:fs"
import { request } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { FakeRuntime } from "@workbench/agent-runtime/fake"
import { afterAll, beforeAll, expect, test } from "vitest"

import { startHost, type StartedHost } from "./start.ts"

const root = mkdtempSync(join(tmpdir(), "workbench-ws-"))
let host: StartedHost

beforeAll(async () => {
  host = await startHost({
    stateDir: join(root, "state"),
    home: root,
    runtime: new FakeRuntime(),
    webDir: join(root, "web"),
    version: "test",
  })
})
afterAll(async () => {
  await host.close()
  rmSync(root, { recursive: true, force: true })
})

/** The first message on a connection, or how the Host refused it. */
function hello(url: string, headers: Record<string, string> = {}) {
  return new Promise<string>((done) => {
    // Node's WebSocket takes headers, as a browser's doesn't.
    const Socket = WebSocket as unknown as new (
      url: string,
      options: { headers: Record<string, string> }
    ) => WebSocket
    const socket = new Socket(url, { headers })
    socket.onmessage = ({ data }) => {
      done(JSON.parse(String(data)).type)
      socket.close()
    }
    socket.onerror = () => done("refused")
  })
}

test("a paired Client is greeted", async () => {
  expect(await hello(host.apiUrl)).toBe("hello")
})

test("a Client without the token is refused", async () => {
  expect(await hello(host.apiUrl.replace(/token=.*/, "token=wrong"))).toBe(
    "refused"
  )
})

test("a page from another origin is refused, even with the token", async () => {
  expect(await hello(host.apiUrl, { origin: "http://evil.example" })).toBe(
    "refused"
  )
})

test("a page from the Host's own origin is let in", async () => {
  expect(await hello(host.apiUrl, { origin: host.origin })).toBe("hello")
})

test("a Host header that isn't this Host is refused", async () => {
  // Node's WebSocket won't send another Host header, so upgrade by hand.
  const upgrade = (hostHeader: string) =>
    new Promise<string>((done) => {
      const req = request(host.apiUrl.replace(/^ws/, "http"), {
        headers: {
          host: hostHeader,
          connection: "Upgrade",
          upgrade: "websocket",
          "sec-websocket-version": "13",
          "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
        },
      })
      req.on("upgrade", (_res, socket) => {
        socket.destroy()
        done("upgraded")
      })
      req.on("response", (res) => done(String(res.statusCode)))
      req.end()
    })
  expect(await upgrade(new URL(host.origin).host)).toBe("upgraded")
  expect(await upgrade("evil.example")).toBe("403")
})

test("the Stop command answers, then stops the Host and its Runtime", async () => {
  let closes = 0
  const other = await startHost({
    stateDir: join(root, "state"),
    home: root,
    runtime: new FakeRuntime(),
    webDir: join(root, "web"),
    version: "test",
    closeRuntime: async () => {
      closes++
    },
  })
  const socket = new WebSocket(other.apiUrl)
  const answer = new Promise<unknown>((done) => {
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(String(data))
      if (message.type === "reply") done(message)
    }
  })
  socket.onopen = () =>
    socket.send(JSON.stringify({ id: 1, command: { type: "stop_host" } }))
  expect(await answer).toEqual({ type: "reply", id: 1, result: {} })
  await other.stopped
  await other.close()
  expect(closes).toBe(1)
  await expect(fetch(`${other.origin}/health`)).rejects.toThrow()
})
