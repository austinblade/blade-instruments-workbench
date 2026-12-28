import { readFileSync, writeFileSync } from "node:fs"

import { isWebUrl } from "./rules.ts"

/** Each Session's Page's address, kept by Desktop across restarts. */
export function pageAddresses(file: string) {
  const kept = new Map<string, string>()
  try {
    const read = JSON.parse(readFileSync(file, "utf8")) as object
    for (const [sessionId, url] of Object.entries(read))
      if (isWebUrl(url)) kept.set(sessionId, url)
  } catch {
    // None kept yet.
  }
  const save = () =>
    writeFileSync(file, JSON.stringify(Object.fromEntries(kept)), {
      mode: 0o600,
    })
  return {
    of: (sessionId: string) => kept.get(sessionId),
    keep(sessionId: string, url: string) {
      if (!isWebUrl(url) || kept.get(sessionId) === url) return
      kept.set(sessionId, url)
      save()
    },
    /** Forget every Session's but `sessions`. */
    only(sessions: ReadonlySet<string>) {
      const gone = [...kept.keys()].filter((id) => !sessions.has(id))
      for (const id of gone) kept.delete(id)
      if (gone.length) save()
    },
  }
}
