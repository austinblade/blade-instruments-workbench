import { folderSkills, offeredSkills } from "../domain/index.ts"
import type { SkillFolders } from "./ports/index.ts"

/** Where a Project keeps its own Skills, in its folder. */
const PROJECT_SKILLS = ".agents/skills"

/** The Skills in the Host's skills folder, `folder`, by name. */
export async function hostSkills(folders: SkillFolders, folder: string) {
  return folderSkills(await folders.read(folder))
}

/**
 * The Skills a Session in `project` offers (CONTEXT.md, Skill): those in
 * the Host's skills folder, `hostFolder`, and the Project's own.
 */
export async function skillsFor(
  folders: SkillFolders,
  hostFolder: string,
  project: string
) {
  const [host, own] = await Promise.all([
    folders.read(hostFolder),
    folders.read(`${project.replace(/\/$/, "")}/${PROJECT_SKILLS}`),
  ])
  return offeredSkills(host, own)
}
