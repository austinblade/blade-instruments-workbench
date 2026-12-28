import { randomBytes, timingSafeEqual } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * This repository, when the workbench runs from source: the State Dir is
 * never inside it. A packaged build is bundled, so the same relative path
 * names wherever the app happens to be installed, which is no repository.
 */
const CHECKOUT = fileURLToPath(new URL("../../..", import.meta.url))
const REPO = existsSync(join(CHECKOUT, "pnpm-workspace.yaml"))
  ? CHECKOUT
  : undefined

const inside = (path: string, folder: string | undefined) => {
  if (folder === undefined) return false
  const rel = relative(resolve(folder), resolve(path))
  return !rel.startsWith("..") && !isAbsolute(rel)
}

/**
 * Where this Host keeps what is the workbench's (apps/host/CONTEXT.md):
 * `WORKBENCH_STATE_DIR` if set, else the OS's place for app data. From
 * source that is "Workbench Dev", so developing the workbench never adopts,
 * replaces or writes to the installed app's Host. Never in this repository,
 * and never in ~/.pi.
 */
export function stateDirFrom(
  env: Record<string, string | undefined> = process.env,
  platform: string = process.platform,
  home: string = homedir(),
  fromSource: boolean = REPO !== undefined
) {
  const name = fromSource ? "Workbench Dev" : "Workbench"
  const dir = resolve(
    env.WORKBENCH_STATE_DIR ??
      (platform === "darwin"
        ? join(home, "Library", "Application Support", name)
        : platform === "win32"
          ? join(env.APPDATA ?? join(home, "AppData", "Roaming"), name)
          : join(
              env.XDG_STATE_HOME ?? join(home, ".local", "state"),
              fromSource ? "workbench-dev" : "workbench"
            ))
  )
  if (inside(dir, REPO) || inside(dir, join(home, ".pi")))
    throw new Error(
      `The State Dir can't be ${dir}: it is never in the workbench's repository or in ~/.pi. Set WORKBENCH_STATE_DIR elsewhere.`
    )
  return dir
}

type Pairing = { token: string }

/**
 * The Pairing token this Host issues, kept in the State Dir so a Client
 * stays paired across restarts. Made the first time it is asked for.
 */
export function pairingToken(stateDir: string) {
  const file = join(stateDir, "pairing.json")
  try {
    const { token } = JSON.parse(readFileSync(file, "utf8")) as Pairing
    if (typeof token === "string" && token.length >= 32) return token
  } catch {
    // None yet, or unreadable: issue one.
  }
  const token = randomBytes(24).toString("base64url")
  writePrivately(file, { token } satisfies Pairing)
  return token
}

/** The Pairing token the Host on this State Dir issued, if it has. */
export function readPairingToken(stateDir: string) {
  try {
    const { token } = JSON.parse(
      readFileSync(join(stateDir, "pairing.json"), "utf8")
    ) as Pairing
    return typeof token === "string" ? token : undefined
  } catch {
    return undefined
  }
}

/** The Host Record (CONTEXT.md): which Host is running on this State Dir. */
export type HostRecord = { pid: number; origin: string; version: string }

const recordFile = (stateDir: string) => join(stateDir, "host.json")

/** Say this Host is the one running here, once it listens. */
export function writeHostRecord(stateDir: string, record: HostRecord) {
  writePrivately(recordFile(stateDir), record)
}

/** The Host Record, if there is one; it may name a Host that is gone. */
export function readHostRecord(stateDir: string): HostRecord | undefined {
  try {
    return JSON.parse(readFileSync(recordFile(stateDir), "utf8")) as HostRecord
  } catch {
    return undefined
  }
}

/**
 * The Workbench's address on the Host running on this State Dir, with the
 * Pairing token, or undefined when none is running. Asked for, never
 * printed or logged, so the token stays out of logs.
 */
export function pairedUrl(stateDir: string) {
  const record = readHostRecord(stateDir)
  const token = readPairingToken(stateDir)
  return record && token ? `${record.origin}/#token=${token}` : undefined
}

/** Take the Host Record away, if it is still `pid`'s: a newer Host's stays. */
export function clearHostRecord(stateDir: string, pid: number) {
  if (readHostRecord(stateDir)?.pid === pid)
    rmSync(recordFile(stateDir), { force: true })
}

/** Write `value` as JSON that only this user can read, all at once. */
export function writePrivately(file: string, value: unknown) {
  mkdirSync(join(file, ".."), { recursive: true, mode: 0o700 })
  writeFileSync(`${file}.tmp`, JSON.stringify(value), { mode: 0o600 })
  renameSync(`${file}.tmp`, file)
}

/** Whether `given` is the token, in constant time. */
export function isToken(given: string | null | undefined, token: string) {
  if (!given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}
