import { spawn } from "node:child_process"
import { closeSync, mkdirSync, openSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { HostClient, webSocketTransport } from "@workbench/host-client"

import { readHostRecord, readPairingToken } from "@workbench/local-host"

/*
 * Desktop's local Host (adr/0001): adopt the one running on the State Dir,
 * if it is alive and of Desktop's own Version, else stop it and start one.
 * A Host Desktop starts is detached, so it outlives Desktop; Desktop never
 * stops it on quit.
 */

export type LocalHostOptions = {
  stateDir: string
  /** Desktop's Version: the only one it adopts, and the one it starts. */
  version: string
  /** Runs the Host: Electron's own binary, as Node (ELECTRON_RUN_AS_NODE). */
  execPath: string
  /** The Host's entry point, run as a file: apps never import each other. */
  entry: string
  /** The built Workbench the Host serves; the Host's own default if unset. */
  webDir?: string
  /** The pinned nono the Host runs its Agents under; its own default if unset. */
  nono?: string
  /**
   * The PATH a Host it starts runs with; Desktop's own if unset or if it
   * says none. Asked only when a Host is started, not when one is adopted.
   */
  path?: () => Promise<string | undefined>
}

export type LocalHost = {
  origin: string
  pid: number
  /** The Workbench's address on it, paired: what a window loads. */
  workbench: string
  /** The Host API's address on it, paired: what a Client connects to. */
  api: string
  /** Whether it was running already, rather than started now. */
  adopted: boolean
}

/** A running Host on `stateDir` of Desktop's Version, adopted or started. */
export async function openLocalHost(options: LocalHostOptions) {
  const running = await runningHost(options.stateDir)
  if (running?.version === options.version)
    return paired(options.stateDir, running, true)
  if (running) await stopHost(options.stateDir, running)
  return paired(options.stateDir, await startHost(options), false)
}

type Running = { pid: number; origin: string; version: string }

/**
 * The Host the Host Record names, if it is running: its pid is alive and
 * its health check answers with that pid, so a stale record or a reused pid
 * is not mistaken for it. Its Version is the one it reports now.
 */
export async function runningHost(
  stateDir: string
): Promise<Running | undefined> {
  const record = readHostRecord(stateDir)
  if (!record || !alive(record.pid)) return undefined
  const health = await fetch(`${record.origin}/health`, {
    signal: AbortSignal.timeout(2000),
  })
    .then((res) => res.json() as Promise<{ pid?: number; version?: string }>)
    .catch(() => undefined)
  if (health?.pid !== record.pid) return undefined
  return {
    pid: record.pid,
    origin: record.origin,
    version: `${health.version}`,
  }
}

/**
 * Stop a Host: by the Stop command, and if it is still there after a while
 * (a Host of another Version may not know the command), by signal.
 */
async function stopHost(stateDir: string, host: Running) {
  const token = readPairingToken(stateDir)
  if (token) {
    const url = `${host.origin.replace(/^http/, "ws")}/api/host?token=${token}`
    const client = new HostClient(webSocketTransport(url))
    await Promise.race([client.stopHost(), sleep(2000)]).catch(() => {})
    await client.close()
  }
  if (await gone(host.pid, 3000)) return
  signal(host.pid, "SIGTERM")
  if (await gone(host.pid, 3000)) return
  signal(host.pid, "SIGKILL")
  await gone(host.pid, 1000)
}

/**
 * Start a Host on Electron's own binary, so no Node need be installed and a
 * Finder launch's PATH doesn't matter. Detached, in its own process group,
 * writing to `host.log` rather than to a pipe that would close with
 * Desktop. Ready once it has written its Host Record.
 */
async function startHost(options: LocalHostOptions): Promise<Running> {
  mkdirSync(options.stateDir, { recursive: true, mode: 0o700 })
  const path = await options.path?.()
  const log = openSync(join(options.stateDir, "host.log"), "a", 0o600)
  const child = spawn(options.execPath, [options.entry], {
    detached: true,
    windowsHide: true,
    stdio: ["ignore", log, log],
    env: {
      ...process.env,
      ...(path ? { PATH: path } : {}),
      ELECTRON_RUN_AS_NODE: "1",
      WORKBENCH_STATE_DIR: options.stateDir,
      WORKBENCH_VERSION: options.version,
      WORKBENCH_HOST_PORT: "0",
      ...(options.webDir ? { WORKBENCH_WEB_DIR: options.webDir } : {}),
      ...(options.nono ? { WORKBENCH_NONO: options.nono } : {}),
    },
  })
  closeSync(log)
  child.unref()
  let exited: number | null | undefined
  child.once("exit", (code) => (exited = code))
  const until = Date.now() + 15_000
  while (Date.now() < until) {
    if (exited !== undefined)
      throw new Error(
        `The Host exited before listening (${exited}); see ${join(options.stateDir, "host.log")}`
      )
    const running = await runningHost(options.stateDir)
    if (running && running.pid === child.pid) return running
    await sleep(50)
  }
  throw new Error("The Host didn't start listening within 15s")
}

function paired(stateDir: string, host: Running, adopted: boolean) {
  const token = readPairingToken(stateDir)
  if (!token) throw new Error(`The Host at ${host.origin} has no Pairing`)
  return {
    origin: host.origin,
    pid: host.pid,
    workbench: `${host.origin}/#token=${token}`,
    api: `${host.origin.replace(/^http/, "ws")}/api/host?token=${token}`,
    adopted,
  } satisfies LocalHost
}

function alive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // Running, but not ours to signal: still alive.
    return (error as NodeJS.ErrnoException).code === "EPERM"
  }
}

function signal(pid: number, name: NodeJS.Signals) {
  try {
    process.kill(pid, name)
  } catch {
    // Gone already.
  }
}

async function gone(pid: number, within: number) {
  const until = Date.now() + within
  while (alive(pid)) {
    if (Date.now() > until) return false
    await sleep(50)
  }
  return true
}
