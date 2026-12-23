import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import type { AgentFolders, SkillFile, SkillFolders } from "@workbench/projects"

/** A SKILL.md or AGENT.md bigger than this isn't read: none is that long. */
const MOST_READ = 256 * 1024

/**
 * Skills folders on disk (contexts/projects, Skill): each folder directly
 * in one with a SKILL.md is a Skill. A folder that isn't there has none.
 */
export const skillFolders = (): SkillFolders => definitions("SKILL.md")

/**
 * Agents folders on disk (contexts/projects, Named Agent): each folder
 * directly in one with an AGENT.md is a Named Agent.
 */
export const agentFolders = (): AgentFolders => definitions("AGENT.md")

function definitions(name: string): SkillFolders {
  return {
    async read(folder) {
      const entries = await readdir(folder, { withFileTypes: true }).catch(
        () => []
      )
      const read = await Promise.all(
        entries
          .filter((e) => e.isDirectory() && !e.name.startsWith("."))
          .map((e) => definition(join(folder, e.name), name))
      )
      return read.filter((file): file is SkillFile => !!file)
    },
  }
}

async function definition(
  folder: string,
  name: string
): Promise<SkillFile | undefined> {
  const path = join(folder, name)
  try {
    const text = await readFile(path, "utf8")
    return text.length > MOST_READ ? undefined : { folder, path, text }
  } catch {
    return undefined
  }
}
