import fs from "node:fs"
import path from "node:path"

import type { ProjectSettingsStore } from "@workbench/projects"

type Stored = Record<string, Record<string, boolean>>

function loadFile(filePath: string): Stored {
  try {
    const raw = fs.readFileSync(filePath, "utf8")
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== "object" || parsed === null) return {}
    return parsed as Stored
  } catch {
    return {}
  }
}

function saveFile(filePath: string, data: Stored) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8")
  fs.renameSync(tmp, filePath)
}

/** Per-Project Extension overrides kept in `<stateDir>/extensions.json`. */
export function extensionsSettingsFile(stateDir: string): ProjectSettingsStore {
  const filePath = path.join(stateDir, "extensions.json")
  return {
    async read(project) {
      const all = loadFile(filePath)
      return all[project] ?? {}
    },
    async write(project, id, enabled) {
      const all = loadFile(filePath)
      all[project] = { ...all[project], [id]: enabled }
      saveFile(filePath, all)
    },
  }
}
