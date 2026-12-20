import { randomBytes, timingSafeEqual } from "node:crypto"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/** This repository: the State Dir is never inside it. */
const REPO = fileURLToPath(new URL("../../..", import.meta.url))

const inside = (path: string, folder: string) => {
  const rel = relative(resolve(folder), resolve(path))
  return !rel.startsWith("..") && !isAbsolute(rel)
}

/**
 * Where this Host keeps what is the workbench's (apps/host/CONTEXT.md):
 * `WORKBENCH_STATE_DIR` if set, else the OS's place for app data. Never in
 * this repository, and never in ~/.pi.
 */
export function stateDirFrom(
  env: Record<string, string | undefined> = process.env,
  platform: string = process.platform,
  home: string = homedir()
) {
  const dir = resolve(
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
  mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  writeFileSync(`${file}.tmp`, JSON.stringify({ token } satisfies Pairing), {
    mode: 0o600,
  })
  renameSync(`${file}.tmp`, file)
  return token
}

/** Whether `given` is the token, in constant time. */
export function isToken(given: string | null | undefined, token: string) {
  if (!given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}
