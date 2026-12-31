import { execFileSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import type { StartCredential } from "@workbench/sandbox"
import { afterAll, beforeAll, expect, test } from "vitest"

import { createNonoRunner, pinnedNono } from "./index.ts"

/*
 * The Credentials the Agent is given, under the pinned nono, for real
 * (adr/0018): it holds a stand-in, never the key; the stand-in reaches the
 * key's origin as the key; a request without it is turned away; and the
 * Keychain stays out of reach. The key's origin is a server on this
 * machine, so nothing leaves it.
 */

const root = realpathSync(mkdtempSync(join(tmpdir(), "nono-credentials-")))
const stateDir = join(root, "state")
const folder = join(root, "project")
const keyFile = join(stateDir, "credentials", "example")
const key = "sk-real-0123456789"

const node = realpathSync(process.execPath)
const nono = pinnedNono()
if (!nono) throw new Error("No pinned nono here: run `pnpm nono` first")
const runner = createNonoRunner({
  nono,
  stateDir,
  home: join(root, "home"),
  policyFor: () => ({
    changes: [folder],
    readOnly: [],
    reads: [],
    // A host, so nono runs its proxy, and none the Credential's origin is.
    network: { hosts: ["example.com"], ports: [] },
  }),
})

/** What the origin heard: each request's path and Authorization. */
const heard: { path: string; auth?: string }[] = []
const origin = createServer((request, response) => {
  heard.push({ path: request.url ?? "", auth: request.headers.authorization })
  response.end("from the origin")
})
let credential: StartCredential

beforeAll(async () => {
  mkdirSync(folder, { recursive: true })
  mkdirSync(dirname(keyFile), { recursive: true })
  writeFileSync(keyFile, key, { mode: 0o600 })
  await new Promise<void>((done) => origin.listen(0, "127.0.0.1", done))
  const { port } = origin.address() as { port: number }
  credential = {
    origin: `http://127.0.0.1:${port}`,
    env: "EXAMPLE_TOKEN",
    baseUrlEnv: "EXAMPLE_BASE_URL",
    file: keyFile,
    header: { name: "Authorization", value: "Bearer {}" },
    standIn: "sk-stand-in-{}",
  }
})

afterAll(() => {
  origin.close()
  rmSync(root, { recursive: true, force: true })
})

/** Run `script` as the Agent, given the Credential, and what it printed. */
async function run(script: string, home = join(root, "home")) {
  const child = runner.start({
    project: folder,
    purpose: "agent",
    command: node,
    args: ["-e", script],
    cwd: folder,
    env: { PATH: "/usr/bin:/bin", HOME: home },
    needs: { read: [dirname(dirname(node))], write: [] },
    credentials: [credential],
  })
  const chunks: Uint8Array[] = []
  child.onStdout((chunk) => chunks.push(chunk))
  await child.exited
  return Buffer.concat(chunks).toString("utf8").trim()
}

/** A script that sends `auth` to the Credential's address, and prints what it heard. */
const sends = (auth: string) => `
  fetch(process.env.EXAMPLE_BASE_URL + "/v1/messages", { method: "POST", headers: { authorization: ${auth} } })
    .then(async (r) => console.log(r.status, await r.text()), (e) => console.log(e.cause?.code ?? e.message))`

test("it holds a stand-in, never the key, and can't read the key's file", async () => {
  const out = await run(
    `console.log(JSON.stringify(process.env)); try { require("node:fs").readFileSync(${JSON.stringify(keyFile)}); console.log("ok") } catch (e) { console.log(e.code) }`
  )
  const [env, read] = out.split("\n")
  expect(env).not.toContain(key)
  expect(JSON.parse(env!).EXAMPLE_TOKEN).toMatch(/^sk-stand-in-[0-9a-f]+$/)
  expect(read).toMatch(/^(EPERM|EACCES)$/)
})

test("its stand-in reaches the origin as the key", async () => {
  heard.length = 0
  const out = await run(sends(`"Bearer " + process.env.EXAMPLE_TOKEN`))
  expect(out).toBe("200 from the origin")
  expect(heard).toEqual([{ path: "/v1/messages", auth: `Bearer ${key}` }])
})

test("a request without its stand-in is turned away before the origin", async () => {
  heard.length = 0
  const out = await run(sends(`"Bearer sk-stand-in-guessed"`))
  expect(out).toMatch(/^401/)
  expect(heard).toEqual([])
})

test.runIf(process.platform === "darwin")(
  "it can't reach my Keychain",
  async () => {
    // With my own home, as the Host's Agent has it, `security` finds my
    // Keychain when nothing stops it: so it is the sandbox that refuses.
    const home = process.env.HOME!
    execFileSync("/usr/bin/security", ["show-keychain-info"], {
      stdio: "ignore",
      env: { PATH: "/usr/bin:/bin", HOME: home },
    })
    const out = await run(
      `try { require("node:child_process").execFileSync("/usr/bin/security", ["show-keychain-info"], { stdio: "ignore" }); console.log("ok") } catch (e) { console.log("refused", e.status) }`,
      home
    )
    expect(out).toMatch(/^refused/)
  }
)
