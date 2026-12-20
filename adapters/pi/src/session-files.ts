import { readdirSync, rmSync } from "node:fs"
import { join } from "node:path"

import { piPaths } from "./launch.ts"

/**
 * Remove what pi keeps of a Session, so it can never be resumed with its
 * memory. pi names each Session's file `<timestamp>_<id>.jsonl` in the
 * Session dir the adapter gives it (launch.ts).
 */
export function removeSessionFiles(stateDir: string, sessionId: string) {
  const { sessionDir } = piPaths(stateDir)
  let names: string[]
  try {
    names = readdirSync(sessionDir)
  } catch {
    return
  }
  for (const name of names)
    if (name.endsWith(`_${sessionId}.jsonl`))
      rmSync(join(sessionDir, name), { force: true })
}
