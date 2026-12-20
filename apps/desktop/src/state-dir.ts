import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

/*
 * The local Host's State Dir, as Desktop finds it: the same rule as
 * apps/host/src/state-dir.ts, which a Host enforces. Desktop can't import
 * the Host (apps never import each other), so the rule is said twice; change
 * both together. Desktop passes the one it found to the Host it starts, so
 * the two can't disagree about a Host Desktop started.
 */
export function stateDirFrom(
  env: Record<string, string | undefined> = process.env,
  platform: string = process.platform,
  home: string = homedir()
) {
  return resolve(
    env.WORKBENCH_STATE_DIR ??
      (platform === "darwin"
        ? join(home, "Library", "Application Support", "Workbench")
        : platform === "win32"
          ? join(env.APPDATA ?? join(home, "AppData", "Roaming"), "Workbench")
          : join(
              env.XDG_STATE_HOME ?? join(home, ".local", "state"),
              "workbench"
            ))
  )
}

/** The Host Record (apps/host/CONTEXT.md): `host.json`, as a Host writes it. */
export type HostRecord = { pid: number; origin: string; version: string }

const readJson = <T>(file: string): T | undefined => {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T
  } catch {
    return undefined
  }
}

/** The Host Record, if any. It may name a Host that has gone. */
export const readHostRecord = (stateDir: string) =>
  readJson<HostRecord>(join(stateDir, "host.json"))

/** The Pairing token the Host on this State Dir issues, if it has. */
export const readPairingToken = (stateDir: string) =>
  readJson<{ token: string }>(join(stateDir, "pairing.json"))?.token
