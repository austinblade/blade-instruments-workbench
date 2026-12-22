import { existsSync, readFileSync, writeFileSync } from "node:fs"

import type { UpdateSource } from "./update-source.ts"
import type { AutomaticStore } from "./updates.ts"

/*
 * Update sources other than GitHub Releases, and where the person's choice
 * of background downloads is kept.
 */

/** No source: from a checkout, there is nothing to update to. */
export const noUpdates: UpdateSource = {
  check: async () => undefined,
  download: async () => {},
  install: () => {},
}

/**
 * For tests: a feed that is one JSON file, `{ "version": "…" }`, naming the
 * version published. Fetching takes no time; installing asks `relaunch`.
 */
export function feedUpdates(
  file: string,
  running: string,
  relaunch: () => void
): UpdateSource {
  return {
    check: async () => {
      if (!existsSync(file)) return undefined
      const { version } = JSON.parse(readFileSync(file, "utf8")) as {
        version: string
      }
      return version === running ? undefined : { version }
    },
    download: async (progress) => progress(100),
    install: relaunch,
  }
}

/** Background downloads, on unless the person turned them off, kept in `file`. */
export function automaticStore(file: string): AutomaticStore {
  return {
    read: () => {
      try {
        const kept = JSON.parse(readFileSync(file, "utf8")) as {
          automatic?: unknown
        }
        return kept.automatic !== false
      } catch {
        return true
      }
    },
    write: (automatic) => writeFileSync(file, JSON.stringify({ automatic })),
  }
}
