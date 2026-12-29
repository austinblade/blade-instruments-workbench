import { execFileSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { lookup } from "node:dns/promises"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import type { ProcessStart } from "@workbench/sandbox"
import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { createNonoRunner, pinnedNono, type NonoPolicy } from "./index.ts"

/*
 * The Agent under the pinned nono, for real (adr/0017): what it may touch,
 * what it may not, and that the Runner's promises to its starter (stdout
 * byte for byte, its own environment, stopping by closing stdin) still
 * hold. Fixtures sit in the system's temp folder, which nono's default
 * groups would grant, so they prove the profile doesn't.
 */

const root = realpathSync(mkdtempSync(join(tmpdir(), "processes-nono-")))
const stateDir = join(root, "state")
/** A repository, with a linked Worktree the Session works in. */
const repository = join(root, "dev", "tally")
const worktree = join(root, "dev", ".worktrees", "tally-rounding")
const instructions = join(root, "dev", "AGENTS.md")
const secret = join(root, "secret.txt")
const sibling = join(root, "dev", "other", "notes.txt")
/** The person's home, with one tool's cache in it, and a folder of others'. */
const home = join(root, "home")
const npmCache = join(home, ".npm")
const otherCaches = join(home, ".cache")

/** The site its Policy names, and the ports on this machine it opens. */
const ALLOWED = "example.com"
const opened: number[] = []

/** The Agent's Policy: "Project", as the Host renders it for `worktree`. */
const policy: NonoPolicy = {
  changes: [worktree, join(repository, ".git"), npmCache],
  readOnly: [
    join(repository, ".git", "config"),
    join(repository, ".git", "hooks"),
  ],
  reads: [instructions],
  network: { hosts: [ALLOWED], ports: opened },
  env: { FROM_THE_POLICY: "yes" },
}

/** git, on a PATH of its own folder and the system's. */
const git = realpathSync(execFileSync("which", ["git"]).toString().trim())
const PATH = [dirname(git), "/usr/bin", "/bin"].join(":")
/** The node that runs a child, and its installation, which it must read. */
const node = realpathSync(process.execPath)
const nodeInstall = dirname(dirname(node))

const nono = pinnedNono()
if (!nono) throw new Error("No pinned nono here: run `pnpm nono` first")
const runner = createNonoRunner({
  nono,
  stateDir,
  home,
  policyFor: () => policy,
})

const agent = (
  script: string,
  overrides: Partial<ProcessStart> = {}
): ReturnType<typeof runner.start> =>
  runner.start({
    project: repository,
    purpose: "agent",
    command: node,
    args: ["-e", script],
    cwd: worktree,
    env: { PATH, HOME: home, LANG: "en_US.UTF-8" },
    needs: { read: [nodeInstall, dirname(git)], write: [] },
    ...overrides,
  })

const collect = (on: (l: (c: Uint8Array) => void) => unknown) => {
  const chunks: Uint8Array[] = []
  on((chunk) => chunks.push(chunk))
  return () => Buffer.concat(chunks).toString("utf8")
}

/** Run `script` as the Agent, and what it printed and how it ended. */
async function run(script: string, overrides?: Partial<ProcessStart>) {
  const child = agent(script, overrides)
  const out = collect(child.onStdout)
  const err = collect(child.onStderr)
  const exit = await child.exited
  return { exit, out: out(), err: err() }
}

/** A server on this machine that says hello, and its port. */
async function hello() {
  const server = createServer((socket) => socket.end("hello\n"))
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  return { server, port: (server.address() as { port: number }).port }
}
let local: Awaited<ReturnType<typeof hello>>
let closed: Awaited<ReturnType<typeof hello>>

/** A script that connects to `host`:`port` and prints what it hears, or the error's code. */
const connects = (port: number, host: string) =>
  `require("node:net").connect(${port}, ${JSON.stringify(host)}).on("data", (d) => process.stdout.write(d)).on("error", (e) => console.log(e.code)).setTimeout(2000, () => process.exit())`

/**
 * A script that asks the proxy nono gave it for a tunnel to `host`, and
 * prints the status it answers.
 */
const tunnels = (host: string) => `
  const proxy = new URL(process.env.HTTPS_PROXY ?? "http://missing:1")
  const auth = Buffer.from(decodeURIComponent(proxy.username) + ":" + decodeURIComponent(proxy.password)).toString("base64")
  const socket = require("node:net").connect(Number(proxy.port), proxy.hostname)
  socket.on("error", (e) => console.log(e.code))
  socket.on("connect", () => socket.write("CONNECT ${host}:443 HTTP/1.1\\r\\nHost: ${host}:443\\r\\nProxy-Authorization: Basic " + auth + "\\r\\n\\r\\n"))
  socket.once("data", (d) => { console.log(String(d).split(" ")[1]); socket.destroy() })`

/** A script that tries `body` and prints "ok" or the error's code. */
const tries = (body: string) =>
  `const fs = require("node:fs"); try { ${body}; console.log("ok") } catch (e) { console.log(e.code) }`

beforeAll(async () => {
  local = await hello()
  closed = await hello()
  opened.push(local.port)
  mkdirSync(stateDir, { recursive: true })
  mkdirSync(repository, { recursive: true })
  mkdirSync(dirname(sibling), { recursive: true })
  mkdirSync(npmCache, { recursive: true })
  mkdirSync(otherCaches, { recursive: true })
  const g = (cwd: string, ...args: string[]) =>
    execFileSync(git, args, { cwd, env: { PATH, HOME: root } })
  g(repository, "init", "-q", "-b", "main")
  g(
    repository,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "first"
  )
  g(repository, "worktree", "add", "-q", "-b", "rounding", worktree)
  writeFileSync(instructions, "# Instructions\n")
  writeFileSync(secret, "secret\n")
  writeFileSync(sibling, "notes\n")
})

afterAll(() => {
  local.server.close()
  closed.server.close()
  rmSync(root, { recursive: true, force: true })
})

describe("what the Agent may touch", () => {
  test("it changes its Worktree", async () => {
    const { out } = await run(tries(`fs.writeFileSync("made.txt", "hi")`))
    expect(out.trim()).toBe("ok")
  })

  test("it commits from its linked Worktree", async () => {
    const { exit, err } = await run(
      `require("node:child_process").execFileSync(${JSON.stringify(git)}, ["-c", "user.name=a", "-c", "user.email=a@a", "commit", "-q", "--allow-empty", "-m", "from the Agent"], { stdio: "inherit" })`
    )
    expect(err).not.toMatch(/fatal/)
    expect(exit.code).toBe(0)
  })

  test("it reads the AGENTS.md above its Project", async () => {
    const { out } = await run(
      tries(`fs.readFileSync(${JSON.stringify(instructions)})`)
    )
    expect(out.trim()).toBe("ok")
  })

  test("it changes a tool's cache in the home", async () => {
    const entry = JSON.stringify(join(npmCache, "_cacache"))
    const { out } = await run(tries(`fs.mkdirSync(${entry})`))
    expect(out.trim()).toBe("ok")
  })

  test("it reaches a site its Policy names, through nono's proxy", async () => {
    const { out } = await run(tunnels(ALLOWED))
    expect(out.trim()).toBe("200")
  })

  test("it reaches this machine on a port its Policy opens", async () => {
    const { out } = await run(connects(local.port, "127.0.0.1"))
    expect(out.trim()).toBe("hello")
  })

  test("it looks up localhost", async () => {
    const { out } = await run(
      `require("node:dns").lookup("localhost", (e) => console.log(e ? e.code : "ok"))`
    )
    expect(out.trim()).toBe("ok")
  })
})

describe("what the Agent may not reach", () => {
  test("the proxy refuses a site its Policy doesn't name", async () => {
    const { out } = await run(tunnels("example.org"))
    expect(out.trim()).toBe("403")
  })

  test("it can't connect to an address around the proxy", async () => {
    const { out } = await run(connects(443, "1.1.1.1"))
    expect(out.trim()).toMatch(/^(EPERM|EACCES)$/)
  })

  test("it can't reach this machine on a port its Policy doesn't open", async () => {
    const { out } = await run(connects(closed.port, "127.0.0.1"))
    expect(out.trim()).toMatch(/^(EPERM|EACCES)$/)
  })

  test("it can't look names up", async () => {
    // The Host can, so it is the sandbox that refuses.
    await expect(lookup("example.com")).resolves.toBeTruthy()
    const { out } = await run(
      `require("node:dns").lookup("example.com", (e) => console.log(e ? e.code : "ok"))`
    )
    expect(out.trim()).not.toBe("ok")
  })
})

describe("what the Agent may not touch", () => {
  test("it can't read outside its grants, even in the temp folder", async () => {
    const { out } = await run(
      tries(`fs.readFileSync(${JSON.stringify(secret)})`)
    )
    expect(out.trim()).toMatch(/^(EPERM|EACCES)$/)
  })

  test("it can't read another folder beside its Project", async () => {
    const { out } = await run(
      tries(`fs.readFileSync(${JSON.stringify(sibling)})`)
    )
    expect(out.trim()).toMatch(/^(EPERM|EACCES)$/)
  })

  test("it can't write outside its grants", async () => {
    const { out } = await run(
      tries(
        `fs.writeFileSync(${JSON.stringify(join(root, "dev", "escaped.txt"))}, "x")`
      )
    )
    expect(out.trim()).toMatch(/^(EPERM|EACCES)$/)
  })

  test("it can't change the rest of the home, other caches too", async () => {
    const { out } = await run(
      tries(`fs.writeFileSync(${JSON.stringify(join(otherCaches, "x"))}, "x")`)
    )
    expect(out.trim()).toMatch(/^(EPERM|EACCES)$/)
  })

  test("it can't change its repository's git config", async () => {
    const config = join(repository, ".git", "config")
    const { out } = await run(
      tries(`fs.appendFileSync(${JSON.stringify(config)}, "[core]\\n")`)
    )
    expect(out.trim()).toMatch(/^(EPERM|EACCES)$/)
  })

  test("it can't add a git hook", async () => {
    const hook = join(repository, ".git", "hooks", "pre-commit")
    const { out } = await run(
      tries(`fs.writeFileSync(${JSON.stringify(hook)}, "#!/bin/sh\\n")`)
    )
    expect(out.trim()).toMatch(/^(EPERM|EACCES)$/)
  })
})

describe("the Runner's promises hold under nono", () => {
  test("stdout carries only the child's bytes, in order", async () => {
    const lines = Array.from({ length: 200 }, (_, i) =>
      JSON.stringify({ i, pad: "x".repeat(i) })
    )
    const { out } = await run(
      `for (const l of ${JSON.stringify(lines)}) process.stdout.write(l + "\\n")`
    )
    expect(out).toBe(lines.map((l) => `${l}\n`).join(""))
  })

  test("the child gets the environment it is given, and no more of the Host's", async () => {
    process.env.WORKBENCH_TEST_LEAK = "leaked"
    const { out } = await run(
      `console.log(JSON.stringify(Object.keys(process.env)))`,
      {
        env: { PATH, HOME: join(root, "home"), ONLY: "this" },
      }
    )
    delete process.env.WORKBENCH_TEST_LEAK
    const keys = JSON.parse(out) as string[]
    expect(keys).toContain("ONLY")
    expect(keys).toContain("FROM_THE_POLICY")
    // Its commands are found on it: nono passes it only when allowed.
    expect(keys).toContain("PATH")
    expect(keys).not.toContain("WORKBENCH_TEST_LEAK")
  })

  test("each start has a TMPDIR of its own, gone once it ends", async () => {
    const { out } = await run(
      tries(
        `fs.writeFileSync(require("node:path").join(require("node:os").tmpdir(), "t"), "x"); console.log(require("node:os").tmpdir())`
      )
    )
    const [tmp, ok] = out.trim().split("\n")
    expect(ok).toBe("ok")
    expect(tmp!.startsWith(stateDir)).toBe(true)
    expect(() => readdirSync(tmp!)).toThrow()
  })

  test("closing stdin stops the child and nono, and nothing is left running", async () => {
    const child = agent(
      `process.stdin.resume(); process.stdin.on("end", () => process.exit(0))`
    )
    const pid = child.pid
    expect(pid).toBeDefined()
    expect(await child.stop()).toEqual({ code: 0, signal: null })
    expect(() => process.kill(pid!, 0)).toThrow()
  })

  test("nono keeps its state in the State Dir", async () => {
    await run(`console.log("hi")`)
    expect(readdirSync(stateDir)).toContain("nono")
  })
})
