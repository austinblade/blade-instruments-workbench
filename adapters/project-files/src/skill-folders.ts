import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import type { SkillFile, SkillFolders } from "@workbench/projects"

/** A SKILL.md bigger than this isn't read: no skill is that long. */
const MOST_READ = 256 * 1024

/**
 * Skills folders on disk (contexts/projects, Skill): each folder directly
 * in one with a SKILL.md is a Skill. A folder that isn't there has none.
 */
export function skillFolders(): SkillFolders {
  return {
    async read(folder) {
      const entries = await readdir(folder, { withFileTypes: true }).catch(
        () => []
      )
      const read = await Promise.all(
        entries
          .filter((e) => e.isDirectory() && !e.name.startsWith("."))
          .map((e) => skillFile(join(folder, e.name)))
      )
      return read.filter((file): file is SkillFile => !!file)
    },
  }
}

async function skillFile(folder: string): Promise<SkillFile | undefined> {
  const path = join(folder, "SKILL.md")
  try {
    const text = await readFile(path, "utf8")
    return text.length > MOST_READ ? undefined : { folder, path, text }
  } catch {
    return undefined
  }
}
