// The Process Runner under the pinned nono (adr/0008, adr/0017): the
// Agent, and everything it runs, sandboxed to its Sandbox Policy.
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

import type {
  ProcessExit,
  ProcessStart,
  RunningProcess,
} from "@workbench/sandbox"

import { renderProfile, type NonoPolicy } from "./profile.ts"

export type { NonoPolicy } from "./profile.ts"
export { pinnedNono, NONO_VERSION } from "./pinned.ts"

/** How long a child may take to exit after its stdin closes, by default. */
const GRACE_MS = 5_000
/** How long its exit waits on output a grandchild still holds open. */
const DRAIN_MS = 1_000

export type NonoRunnerOptions = {
  /** The pinned nono's absolute path. */
  nono: string
  /** The Host's State Dir: nono's state, and each start's TMPDIR, go in it. */
  stateDir: string
  /** The Sandbox Policy for a start. */
  policyFor(start: ProcessStart): NonoPolicy
  /** The person's home, which is never granted whole. */
  home?: string
}

/** Where nono keeps what it keeps, in the State Dir. */
function nonoDirs(stateDir: string) {
  const root = join(stateDir, "nono")
  return {
    root,
    tmp: join(root, "tmp"),
    profiles: join(root, "profiles"),
    xdg: {
      XDG_CONFIG_HOME: join(root, "config"),
      XDG_STATE_HOME: join(root, "state"),
      XDG_CACHE_HOME: join(root, "cache"),
      XDG_DATA_HOME: join(root, "data"),
    },
  }
}

/**
 * Starts each process under nono, as its Policy says. Only sandboxed
 * starts come here: the Host gives the rest to an unsandboxed runner.
 * nono never relays the child's stdio, so stdout is the child's own bytes.
 * Stopping closes stdin, then sends nono SIGTERM, which it forwards; it
 * never SIGKILLs nono, which would leave the child running unaudited.
 */
export function createNonoRunner(options: NonoRunnerOptions) {
  const dirs = nonoDirs(options.stateDir)
  for (const dir of [dirs.tmp, dirs.profiles, ...Object.values(dirs.xdg)])
    mkdirSync(dir, { recursive: true })
  return { start: (start: ProcessStart) => startUnder(options, dirs, start) }
}

function startUnder(
  { nono, stateDir, policyFor, home }: NonoRunnerOptions,
  dirs: ReturnType<typeof nonoDirs>,
  start: ProcessStart
): RunningProcess {
  const id = randomUUID()
  const tmp = join(dirs.tmp, id)
  mkdirSync(tmp, { recursive: true })
  const policy = policyFor(start)
  const env = { ...start.env, ...policy.env, TMPDIR: tmp }
  const profile = join(dirs.profiles, `${id}.json`)
  writeFileSync(
    profile,
    JSON.stringify(
      renderProfile({
        policy,
        needs: start.needs ?? { read: [], write: [] },
        tmp,
        env,
        guarded: [stateDir],
        home,
        credentials: start.credentials,
      }),
      null,
      2
    )
  )
  const child = spawn(
    nono,
    [
      "run",
      "--silent",
      "--profile",
      profile,
      "--workdir",
      start.cwd,
      "--allow-cwd",
      "--",
      start.command,
      ...start.args,
    ],
    {
      cwd: start.cwd,
      env: {
        ...env,
        ...dirs.xdg,
        NONO_NO_UPDATE_CHECK: "1",
        NONO_NO_PACK_UPDATE_HINTS: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
    }
  )
  const cleanUp = () => {
    rmSync(tmp, { recursive: true, force: true })
    rmSync(profile, { force: true })
  }
  const exited = new Promise<ProcessExit>((done) => {
    const end = (exit: ProcessExit) => {
      cleanUp()
      done(exit)
    }
    child.once("close", (code, signal) => end({ code, signal }))
    child.once("exit", (code, signal) => {
      setTimeout(() => end({ code, signal }), DRAIN_MS).unref()
    })
    child.once("error", (error) => {
      if (child.pid === undefined) {
        child.stderr.emit("data", Buffer.from(`${error.message}\n`))
        end({ code: null, signal: null })
      }
    })
  })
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
      const ended = await within(exited, graceMs)
      if (ended) return ended
      child.stderr.emit(
        "data",
        Buffer.from(
          `nono (pid ${child.pid}) outlived SIGTERM: it is left running, not killed.\n`
        )
      )
      return { code: null, signal: null }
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
 * Whether nono can sandbox a process here: it runs `true` under the same
 * kind of profile an Agent gets. Undefined if it can, or else why not.
 */
export async function nonoCannotRun(
  nono: string | undefined,
  stateDir: string
): Promise<string | undefined> {
  if (!nono) return "nono isn't installed on this Host."
  const folder = join(nonoDirs(stateDir).tmp, `check-${randomUUID()}`)
  mkdirSync(folder, { recursive: true })
  const command = ["/usr/bin/true", "/bin/true"].find((p) => {
    try {
      readFileSync(p)
      return true
    } catch {
      return false
    }
  })
  if (!command) return "There's no `true` to check nono with."
  const child = createNonoRunner({
    nono,
    stateDir,
    policyFor: () => ({
      changes: [],
      readOnly: [],
      reads: [],
      // A host, so nono's proxy is checked too.
      network: { hosts: ["registry.npmjs.org"], ports: [] },
    }),
  }).start({
    project: folder,
    purpose: "agent",
    command,
    args: [],
    cwd: folder,
    // nono needs a HOME, to expand ~ in its groups.
    env: { PATH: "/usr/bin:/bin", HOME: process.env.HOME ?? folder },
  })
  const said: Uint8Array[] = []
  child.onStderr((chunk) => said.push(chunk))
  const exit = await child.exited
  rmSync(folder, { recursive: true, force: true })
  if (exit.code === 0) return undefined
  const why = Buffer.concat(said).toString("utf8").trim().split("\n").at(-1)
  return `nono can't sandbox a process here${why ? `: ${why}` : "."}`
}

/**
 * Stop what a Host before this one left: each nono session still marked
 * running whose supervisor is gone has its child sent SIGTERM, and the
 * TMPDIRs and profiles of starts that never ended are removed. Call it
 * before the first start.
 */
export function sweepNono(stateDir: string) {
  const dirs = nonoDirs(stateDir)
  const sessions = join(dirs.xdg.XDG_STATE_HOME, "nono", "sessions")
  for (const name of safeList(sessions)) {
    try {
      const session = JSON.parse(
        readFileSync(join(sessions, name), "utf8")
      ) as {
        status?: string
        supervisor_pid?: number
        child_pid?: number
      }
      if (session.status !== "running") continue
      if (session.supervisor_pid && alive(session.supervisor_pid)) continue
      if (session.child_pid && alive(session.child_pid))
        process.kill(session.child_pid, "SIGTERM")
    } catch {
      // Not a session nono wrote as this one reads it: leave it be.
    }
  }
  for (const dir of [dirs.tmp, dirs.profiles])
    for (const name of safeList(dir))
      rmSync(join(dir, name), { recursive: true, force: true })
}

function safeList(dir: string) {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

function alive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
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
