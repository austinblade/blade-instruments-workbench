import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { NamingStore, SuggestingStore } from "@workbench/sessions"

/**
 * A setting that is on or off, kept in the State Dir so it outlives the
 * Host. A file that is missing or unreadable means it is on.
 */
function switchFile(stateDir: string, file: string) {
  const path = join(stateDir, file)
  return {
    read() {
      try {
        const kept: unknown = JSON.parse(readFileSync(path, "utf8"))
        return (kept as { on?: unknown })?.on !== false
      } catch {
        return true
      }
    },
    save(on: boolean) {
      mkdirSync(stateDir, { recursive: true })
      writeFileSync(`${path}.next`, `${JSON.stringify({ on }, null, 2)}\n`)
      renameSync(`${path}.next`, path)
    },
  }
}

/** Suggest a next Prompt. */
export const suggestingFile = (stateDir: string): SuggestingStore =>
  switchFile(stateDir, "suggesting.json")

/** Name Sessions automatically. */
export const namingFile = (stateDir: string): NamingStore =>
  switchFile(stateDir, "naming.json")
