import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"

/**
 * The sites the person let each Session's Agent act on (adr/0015), kept in
 * the Extension's data folder, so a restart of the Host doesn't ask again.
 */
export function allowedSites() {
  const places = new Map<string, string>()
  const fileOf = (dataDir: string, sessionId: string) => {
    if (!/^[\w-]+$/.test(sessionId)) throw new Error("Not a Session id")
    const file = path.join(dataDir, "allowed", `${sessionId}.json`)
    places.set(sessionId, file)
    return file
  }
  const read = (file: string): string[] => {
    try {
      const kept: unknown = JSON.parse(readFileSync(file, "utf8"))
      return Array.isArray(kept)
        ? kept.filter((site) => typeof site === "string")
        : []
    } catch {
      return []
    }
  }
  return {
    has: (dataDir: string, sessionId: string, site: string) =>
      read(fileOf(dataDir, sessionId)).includes(site),
    allow(dataDir: string, sessionId: string, site: string) {
      const file = fileOf(dataDir, sessionId)
      mkdirSync(path.dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify([...read(file), site]))
    },
    /** The Session is gone: what it was allowed goes too. */
    forget(sessionId: string) {
      const file = places.get(sessionId)
      if (file) rmSync(file, { force: true })
      places.delete(sessionId)
    },
  }
}
