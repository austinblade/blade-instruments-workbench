import { mkdirSync } from "node:fs"
import { join } from "node:path"

import { skillFolders } from "@workbench/project-files"
import { hostSkills, skillsFor } from "@workbench/projects"
import type { SkillCatalog } from "@workbench/sessions"

/**
 * The Host's Skills (contexts/projects, Skill): its own skills folder in
 * the State Dir, made if it isn't there, and the Skills each Project's
 * Sessions offer with them.
 */
export function hostSkillsIn(stateDir: string) {
  const folder = join(stateDir, "skills")
  mkdirSync(folder, { recursive: true })
  const folders = skillFolders()
  return {
    folder,
    /** Every Skill in the Host's skills folder, by name. */
    async list() {
      const skills = await hostSkills(folders, folder)
      return skills.map(({ name, description, problem }) => ({
        name,
        description,
        ...(problem ? { problem } : {}),
      }))
    },
    /** The Skills a new Session in `project` would offer, by name. */
    async forProject(project: string) {
      const skills = await skillsFor(folders, folder, project)
      return skills.map(({ name, description, from }) => ({
        name,
        description,
        from,
      }))
    },
    catalog: {
      forProject: (project) => skillsFor(folders, folder, project),
    } satisfies SkillCatalog,
  }
}

export type HostSkills = ReturnType<typeof hostSkillsIn>
