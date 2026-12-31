import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, expect, test, vi } from "vitest"

import { createProcessRunner } from "./index.ts"

const runner = createProcessRunner()
const folder = realpathSync(mkdtempSync(join(tmpdir(), "processes-node-")))
afterAll(() => rmSync(folder, { recursive: true, force: true }))

const node = (script: string, env: Record<string, string> = {}) =>
  runner.start({
    project: folder,
    purpose: "run",
    command: process.execPath,
    args: ["-e", script],
    cwd: folder,
    env,
  })

const collect = (on: (l: (c: Uint8Array) => void) => unknown) => {
  const chunks: Uint8Array[] = []
  on((chunk) => chunks.push(chunk))
  return () => Buffer.concat(chunks).toString("utf8")
}

test("a child gets only the environment it is given, in its folder", async () => {
  vi.stubEnv("WORKBENCH_TEST_LEAK", "leaked")
  const child = node(
    "console.log(JSON.stringify({ cwd: process.cwd(), env: process.env }))",
    { ONLY: "this" }
  )
  const out = collect(child.onStdout)
  expect(await child.exited).toEqual({ code: 0, signal: null })
  const { cwd, env } = JSON.parse(out()) as {
    cwd: string
    env: Record<string, string>
  }
  expect(cwd).toBe(folder)
  expect(env.ONLY).toBe("this")
  expect(env.WORKBENCH_TEST_LEAK).toBeUndefined()
  vi.unstubAllEnvs()
})

test("it exits only once all its output has been heard", async () => {
  // Output still in its pipes as it exits, as a busy machine leaves it: a
  // grandchild holds stdout and writes after the child has gone.
  const child = node(
    `require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => console.log('late'), 100)"], { stdio: "inherit" }).unref(); console.log("early")`
  )
  const out = collect(child.onStdout)
  expect(await child.exited).toEqual({ code: 0, signal: null })
  expect(out()).toBe("early\nlate\n")
})

test("a grandchild that keeps its pipes open doesn't hold up its exit", async () => {
  const child = node(
    `require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 10000)"], { stdio: "inherit" }).unref()`
  )
  const started = Date.now()
  expect(await child.exited).toEqual({ code: 0, signal: null })
  expect(Date.now() - started).toBeLessThan(3000)
})

test("it talks over stdin and stdout, and stops when its stdin closes", async () => {
  const child = node(
    "process.stdin.on('data', (c) => process.stdout.write('heard ' + c)); process.stdin.on('end', () => process.exit(7))"
  )
  const out = collect(child.onStdout)
  child.write("hello\n")
  await expect.poll(out).toBe("heard hello\n")
  expect(await child.stop()).toEqual({ code: 7, signal: null })
})

test("a child that ignores its stdin closing is ended after its grace", async () => {
  const child = node("setInterval(() => {}, 1000)")
  expect(await child.stop({ graceMs: 50 })).toEqual({
    code: null,
    signal: "SIGTERM",
  })
})

test("a command that can't start says why, and has exited", async () => {
  const child = runner.start({
    project: folder,
    purpose: "run",
    command: join(folder, "no-such-command"),
    args: [],
    cwd: folder,
    env: {},
  })
  const err = collect(child.onStderr)
  expect(await child.exited).toEqual({ code: null, signal: null })
  expect(err()).toContain("ENOENT")
  await child.stop({ graceMs: 10 })
})

test("without a sandbox, a child is given each Credential itself, from the Host's file", async () => {
  const file = join(folder, "token")
  writeFileSync(file, "sk-real-key\n", { mode: 0o600 })
  const child = runner.start({
    project: folder,
    purpose: "agent",
    command: process.execPath,
    args: ["-e", "console.log(JSON.stringify(process.env))"],
    cwd: folder,
    env: { ONLY: "this" },
    credentials: [
      {
        origin: "https://api.example.com",
        env: "EXAMPLE_TOKEN",
        baseUrlEnv: "EXAMPLE_BASE_URL",
        file,
        header: { name: "Authorization", value: "Bearer {}" },
        standIn: "sk-{}",
      },
    ],
  })
  const out = collect(child.onStdout)
  await child.exited
  const env = JSON.parse(out()) as Record<string, string>
  expect(env.EXAMPLE_TOKEN).toBe("sk-real-key")
  // It reaches the origin itself: there is no address in its place.
  expect(env.EXAMPLE_BASE_URL).toBeUndefined()
})

test("a Credential whose file is gone isn't given", async () => {
  const child = runner.start({
    project: folder,
    purpose: "agent",
    command: process.execPath,
    args: ["-e", "console.log(JSON.stringify(process.env))"],
    cwd: folder,
    env: {},
    credentials: [
      {
        origin: "https://api.example.com",
        env: "EXAMPLE_TOKEN",
        baseUrlEnv: "EXAMPLE_BASE_URL",
        file: join(folder, "never-written"),
        header: { name: "Authorization", value: "Bearer {}" },
        standIn: "sk-{}",
      },
    ],
  })
  const out = collect(child.onStdout)
  await child.exited
  expect(JSON.parse(out())).not.toHaveProperty("EXAMPLE_TOKEN")
})
