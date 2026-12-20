import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const claimFile = (stateDir: string) => join(stateDir, "host.claim")

const holderOf = (file: string) => {
  try {
    return Number(readFileSync(file, "utf8")) || undefined
  } catch {
    return undefined
  }
}

/** Whether a process `pid` is running, ours to signal or not. */
export function alive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM"
  }
}

/**
 * Claim `stateDir` for the Host `pid` (apps/host/CONTEXT.md), before it
 * listens, so two Hosts never run on one State Dir. A Claim whose Host has
 * gone is taken over. Returns the release, which leaves another's Claim.
 */
export function claimStateDir(stateDir: string, pid: number) {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  const file = claimFile(stateDir)
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      writeFileSync(file, String(pid), { flag: "wx", mode: 0o600 })
      return () => {
        if (holderOf(file) === pid) rmSync(file, { force: true })
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
    }
    const holder = holderOf(file)
    if (holder !== undefined && holder !== pid && alive(holder))
      throw new Error(
        `A Host (pid ${holder}) is already running on ${stateDir}. If none is, delete ${file}.`
      )
    rmSync(file, { force: true })
  }
  throw new Error(`Couldn't claim ${stateDir}: another Host is starting`)
}
