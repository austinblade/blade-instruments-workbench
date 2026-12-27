import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { SuggestingStore } from "@workbench/sessions"

/**
 * Suggest a next Prompt, kept in the State Dir so it outlives the Host. A
 * file that is missing or unreadable means it is on.
 */
export function suggestingFile(stateDir: string): SuggestingStore {
  const path = join(stateDir, "suggesting.json")
  return {
    read() {
      try {
        const kept: unknown = JSON.parse(readFileSync(path, "utf8"))
        return (kept as { on?: unknown })?.on !== false
      } catch {
        return true
      }
    },
    save(on) {
      mkdirSync(stateDir, { recursive: true })
      writeFileSync(`${path}.next`, `${JSON.stringify({ on }, null, 2)}\n`)
      renameSync(`${path}.next`, path)
    },
  }
}
