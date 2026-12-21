import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { BaseBranchStore } from "@workbench/source-control"

/**
 * Remembers each repository's Base Branch override in the Host's State Dir
 * (`base-branches.json`), keyed by the repository's canonical git common dir.
 */
export function baseBranchesFile(stateDir: string): BaseBranchStore {
  const file = join(stateDir, "base-branches.json")

  const load = (): Record<string, string> => {
    if (!existsSync(file)) return {}
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown
      if (!parsed || typeof parsed !== "object") return {}
      const out: Record<string, string> = {}
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === "string" && value.trim()) out[key] = value
      }
      return out
    } catch {
      return {}
    }
  }

  const save = (map: Record<string, string>) => {
    mkdirSync(stateDir, { recursive: true })
    writeFileSync(file, JSON.stringify(map, null, 2) + "\n", "utf8")
  }

  return {
    get(repoKey) {
      return load()[repoKey] ?? null
    },
    set(repoKey, branch) {
      const map = load()
      if (branch) map[repoKey] = branch
      else delete map[repoKey]
      save(map)
    },
  }
}
