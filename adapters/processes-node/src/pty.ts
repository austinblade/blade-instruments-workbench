// Interactive pseudo-terminal process through node-pty (adr/0008).
import { chmodSync, existsSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"

import { spawn as spawnPty } from "node-pty"

import type { ProcessExit, PtyStart, RunningPty } from "@workbench/sandbox"

const GRACE_MS = 2_000
let checkedHelper = false

/**
 * pnpm can unpack node-pty's macOS prebuilt `spawn-helper` without +x,
 * causing `posix_spawnp failed`. Ensure it is executable once before spawning.
 */
function ensureSpawnHelper(): void {
  if (checkedHelper) return
  checkedHelper = true
  try {
    const req = createRequire(import.meta.url)
    const root = dirname(req.resolve("node-pty/package.json"))
    const helper = join(
      root,
      "prebuilds",
      `${process.platform}-${process.arch}`,
      "spawn-helper"
    )
    if (existsSync(helper) && (statSync(helper).mode & 0o111) === 0) {
      chmodSync(helper, 0o755)
    }
  } catch {
    // Non-prebuilt or non-macOS install; let node-pty handle it.
  }
}

/**
 * Starts an interactive shell or command attached to a pseudo-terminal.
 * Only `adapters/processes-node` imports `node-pty` (adr/0008).
 */
export function startPty({
  command,
  args,
  cwd,
  env,
  cols,
  rows,
}: PtyStart): RunningPty {
  ensureSpawnHelper()
  const pty = spawnPty(command, [...args], {
    name: env.TERM ?? "xterm-256color",
    cols: Math.max(2, Math.floor(cols)),
    rows: Math.max(1, Math.floor(rows)),
    cwd,
    env: { ...env },
  })

  const exited = new Promise<ProcessExit>((done) => {
    pty.onExit(({ exitCode, signal }) => {
      done({
        code: typeof exitCode === "number" ? exitCode : null,
        signal: signal ? String(signal) : null,
      })
    })
  })

  let stopping: Promise<ProcessExit> | undefined
  const stop = ({ graceMs = GRACE_MS } = {}) =>
    (stopping ??= (async () => {
      try {
        pty.kill("SIGTERM")
      } catch {
        // Already exited.
      }
      const exit = await within(exited, graceMs)
      if (exit) return exit
      try {
        pty.kill("SIGKILL")
      } catch {
        // Already exited.
      }
      return exited
    })())

  return {
    pid: pty.pid,
    write: (data) => {
      try {
        pty.write(data)
      } catch {
        // Already exited; exit promise carries the news.
      }
    },
    resize: (nextCols, nextRows) => {
      try {
        pty.resize(
          Math.max(2, Math.floor(nextCols)),
          Math.max(1, Math.floor(nextRows))
        )
      } catch {
        // Already exited.
      }
    },
    onData: (listener) => {
      const sub = pty.onData(listener)
      return () => sub.dispose()
    },
    exited,
    stop,
  }
}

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
