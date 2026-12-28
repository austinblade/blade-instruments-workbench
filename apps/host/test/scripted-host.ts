// A Host for the `@desktop` Seam: main.ts's process (run.ts) exactly, on a
// Fake Runtime that a test scripts from outside the process. Test-only, and
// in test/ so it never ships: nothing in src/ knows it exists. Desktop runs
// it in place of main.ts when WORKBENCH_HOST_ENTRY names it.
//
// The script is reached over a second loopback server, whose port is in
// `<State Dir>/fake-runtime-<pid>.json`:
//
//   POST /will-reply  {"parts": [...], "pause": "before"}   FakeRuntime.willReply
//   GET  /waiting     {"waiting": true}                      FakeRuntime.waiting
//   POST /call-tool   {"sessionId", "name", "input"}        FakeRuntime.invokeTool
//   POST /let-reply                                          FakeRuntime.letReply
//
// It also exits once its State Dir is gone, so a test that forgot to stop it
// leaves no Host running for long.
import { existsSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { join } from "node:path"

import {
  FakeRuntime,
  type Pause,
  type ReplyPart,
} from "@workbench/agent-runtime/fake"

import { runHost } from "../src/run.ts"

// Desktop's Session scenarios start after the account setup has been done.
const runtime = new FakeRuntime({ signedIn: ["anthropic"] })
const { host, stateDir } = await runHost(() => runtime)

const control = createServer((req, res) => {
  let body = ""
  req.on("data", (chunk) => (body += chunk))
  req.on("end", () => {
    const reply = (status: number, value: unknown = {}) =>
      res
        .writeHead(status, { "content-type": "application/json" })
        .end(JSON.stringify(value))
    if (req.method === "POST" && req.url === "/will-reply") {
      const { parts, pause } = JSON.parse(body) as {
        parts: ReplyPart[]
        pause?: Pause
      }
      runtime.willReply(parts, { pause })
      return reply(200)
    }
    if (req.method === "POST" && req.url === "/call-tool") {
      const { sessionId, name, input } = JSON.parse(body) as {
        sessionId: string
        name: string
        input: Record<string, unknown>
      }
      runtime.invokeTool(sessionId, name, input).then(
        (result) => reply(200, result),
        (failed: Error) => reply(200, { text: failed.message, isError: true })
      )
      return
    }
    if (req.method === "GET" && req.url === "/waiting")
      return reply(200, { waiting: runtime.waiting })
    if (req.method === "POST" && req.url === "/let-reply") {
      runtime.letReply()
      return reply(200)
    }
    reply(404)
  })
})
await new Promise<void>((listening) =>
  control.listen(0, "127.0.0.1", listening)
)
const { port } = control.address() as AddressInfo
writeFileSync(
  join(stateDir, `fake-runtime-${process.pid}.json`),
  JSON.stringify({ port })
)

setInterval(() => {
  if (!existsSync(stateDir)) void host.close().then(() => process.exit(0))
}, 500).unref()
