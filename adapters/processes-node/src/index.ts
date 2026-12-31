// The Process Runner, unsandboxed: the one place a process starts (adr/0008).
import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"

import type {
  ProcessExit,
  ProcessRunner,
  ProcessStart,
  RunningProcess,
  StartCredential,
} from "@workbench/sandbox"

import { startPty } from "./pty.ts"

/** How long a child may take to exit after its stdin closes, by default. */
const GRACE_MS = 5_000
/**
 * How long its exit waits on output still in its pipes. They close once
 * read, except when a grandchild that inherited them keeps them open.
 */
const DRAIN_MS = 1_000

/**
 * Starts each process as it is asked, with no sandbox: the Project and
 * Purpose are named for a sandboxed Runner's sake and change nothing here.
 * A child is stopped by closing its stdin; one that outlives its grace gets
 * SIGTERM, then SIGKILL. (processes-nono will never SIGKILL: a killed nono
 * leaves its child running unaudited.)
 */
export function createProcessRunner(): ProcessRunner {
  return { start, startPty }
}

function start({
  command,
  args,
  cwd,
  env,
  credentials = [],
}: ProcessStart): RunningProcess {
  const child = spawn(command, args, {
    cwd,
    env: { ...env, ...given(credentials) },
    stdio: ["pipe", "pipe", "pipe"],
  })
  const exited = new Promise<ProcessExit>((done) => {
    // `exit` can come before the last of its output: `close` comes after.
    child.once("close", (code, signal) => done({ code, signal }))
    child.once("exit", (code, signal) => {
      setTimeout(() => done({ code, signal }), DRAIN_MS).unref()
    })
    // It never started (no such command, no such folder): no exit follows.
    child.once("error", (error) => {
      if (child.pid === undefined) {
        child.stderr.emit("data", Buffer.from(`${error.message}\n`))
        done({ code: null, signal: null })
      }
    })
  })
  // A child that has gone makes its stdin fail to take writes: that is
  // the exit's news, not an error of its own.
  child.stdin.on("error", () => {})

  const listen =
    (stream: NodeJS.ReadableStream) =>
    (listener: (chunk: Uint8Array) => void) => {
      const heard = (chunk: Buffer) => listener(chunk)
      stream.on("data", heard)
      return () => void stream.off("data", heard)
    }

  let stopping: Promise<ProcessExit> | undefined
  const stop = ({ graceMs = GRACE_MS } = {}) =>
    (stopping ??= (async () => {
      child.stdin.end()
      const exit = await within(exited, graceMs)
      if (exit) return exit
      child.kill("SIGTERM")
      return (await within(exited, graceMs)) ?? (child.kill("SIGKILL"), exited)
    })())

  return {
    pid: child.pid,
    write: (chunk) => void child.stdin.write(chunk),
    onStdout: listen(child.stdout),
    onStderr: listen(child.stderr),
    exited,
    stop,
  }
}

/**
 * Each Credential itself, in its variable, read from the Host's file: with
 * no sandbox there is nothing to swap a stand-in (adr/0018). One whose file
 * is gone isn't given.
 */
function given(credentials: readonly StartCredential[]) {
  const env: Record<string, string> = {}
  for (const credential of credentials) {
    try {
      const key = readFileSync(credential.file, "utf8").trim()
      if (key) env[credential.env] = key
    } catch {
      continue
    }
  }
  return env
}

/** `promise`'s value if it settles within `ms`, else undefined. */
async function within<T>(promise: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<undefined>((done) => {
    timer = setTimeout(() => done(undefined), ms)
  })
  try {
    return await Promise.race([promise, late])
  } finally {
    clearTimeout(timer)
  }
}
