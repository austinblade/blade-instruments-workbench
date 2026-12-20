import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { request } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, expect, test } from "vitest"

import { createHostServer } from "./server.ts"

const webDir = mkdtempSync(join(tmpdir(), "workbench-web-"))
const server = createHostServer({ webDir, version: "1.2.3" })
let origin = ""

beforeAll(async () => {
  writeFileSync(join(webDir, "index.html"), "<!doctype html><p>shell</p>")
  mkdirSync(join(webDir, "assets"))
  writeFileSync(join(webDir, "assets", "app.js"), "export {}")
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.close()
  rmSync(webDir, { recursive: true, force: true })
})

test("/health answers with the Host's pid and Version", async () => {
  const res = await fetch(`${origin}/health`)
  expect(await res.json()).toEqual({
    ok: true,
    pid: process.pid,
    version: "1.2.3",
  })
})

test("a deep link gets the shell", async () => {
  const res = await fetch(`${origin}/sessions/abc`)
  expect(res.status).toBe(200)
  expect(await res.text()).toContain("shell")
})

test("a file is served as itself", async () => {
  const res = await fetch(`${origin}/assets/app.js`)
  expect(res.headers.get("content-type")).toMatch(/^text\/javascript/)
})

test("a missing file is a 404, not the shell", async () => {
  const res = await fetch(`${origin}/assets/gone.js`)
  expect(res.status).toBe(404)
})

test("a path cannot climb out of the build", async () => {
  const res = await fetch(`${origin}/%2e%2e/%2e%2e/etc/passwd`)
  expect(await res.text()).not.toContain("root:")
})

test("a Host header that isn't loopback is refused", async () => {
  const status = await new Promise<number | undefined>((done) =>
    request(`${origin}/`, { headers: { host: "evil.example" } }, (res) =>
      done(res.resume().statusCode)
    ).end()
  )
  expect(status).toBe(421)
})
