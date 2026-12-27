import fs from "node:fs"
import path from "node:path"

import type { ExtensionValuesStore } from "@workbench/extensions"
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

type Values = Record<string, Record<string, Record<string, string>>>

/**
 * Per-Project Extension Setting values kept in
 * `<stateDir>/extension-settings.json`, by the key `projectKey` gives a
 * folder, so a Project's Worktrees share them.
 */
export function extensionValuesFile(
  stateDir: string,
  projectKey: (folder: string) => Promise<string>
): ExtensionValuesStore {
  const filePath = path.join(stateDir, "extension-settings.json")
  const load = () => loadFile(filePath) as unknown as Values
  return {
    async read(folder) {
      return load()[await projectKey(folder)] ?? {}
    },
    async write(folder, extensionId, key, value) {
      const project = await projectKey(folder)
      const all = load()
      const mine = { ...all[project]?.[extensionId] }
      if (value === null) delete mine[key]
      else mine[key] = value
      all[project] = { ...all[project], [extensionId]: mine }
      saveFile(filePath, all as unknown as Stored)
    },
  }
}
