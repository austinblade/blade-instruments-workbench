import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs"
import { join } from "node:path"

import { Event } from "@workbench/host-api"
import type { SessionStore } from "@workbench/sessions"

const SUFFIX = ".jsonl"

/**
 * Each Session's Event Log in the State Dir, one JSON line per Event, so
 * Sessions outlive the Host (adr/0010). Appends aren't synced one by one: a
 * crash can lose the last few Events, and cut the last line short, which
 * loading drops.
 */
export function eventLogFiles(stateDir: string): SessionStore {
  const dir = join(stateDir, "event-logs")
  const file = (id: string) => join(dir, `${encodeURIComponent(id)}${SUFFIX}`)
  let made = false
  return {
    load() {
      let names: string[]
      try {
        names = readdirSync(dir).filter((name) => name.endsWith(SUFFIX))
      } catch {
        return []
      }
      return names
        .map((name) => ({ name, born: statSync(join(dir, name)).birthtimeMs }))
        .sort((a, b) => a.born - b.born || a.name.localeCompare(b.name))
        .map(({ name }) => ({
          id: decodeURIComponent(name.slice(0, -SUFFIX.length)),
          events: read(join(dir, name)),
        }))
    },
    append(id, event) {
      if (!made) mkdirSync(dir, { recursive: true, mode: 0o700 })
      made = true
      appendFileSync(file(id), `${JSON.stringify(event)}\n`, { mode: 0o600 })
    },
    remove(id) {
      rmSync(file(id), { force: true })
    },
  }
}

/** A log's Events, up to the first line that isn't one. */
function read(path: string): Event[] {
  const events: Event[] = []
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line) continue
    try {
      events.push(Event.parse(JSON.parse(line)))
    } catch {
      break
    }
  }
  return events
}
