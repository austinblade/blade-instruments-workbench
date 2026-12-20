import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { ModelChoice } from "@workbench/host-api"
import type { DefaultModelStore } from "@workbench/sessions"

/**
 * The Default Model, kept in the State Dir so it outlives the Host. A file
 * that is missing or unreadable means there is none.
 */
export function defaultModelFile(stateDir: string): DefaultModelStore {
  const path = join(stateDir, "default-model.json")
  return {
    read() {
      try {
        return ModelChoice.parse(JSON.parse(readFileSync(path, "utf8")))
      } catch {
        return null
      }
    },
    save(model) {
      mkdirSync(stateDir, { recursive: true })
      writeFileSync(`${path}.next`, `${JSON.stringify(model, null, 2)}\n`)
      renameSync(`${path}.next`, path)
    },
  }
}
