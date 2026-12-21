// What the use cases need from outside, named for the need, not for what
// satisfies it.

import type { SkillFile } from "../../domain/index.ts"

/** A Project's folder, as far as finding its files needs it. */
export interface ProjectFolder {
  /**
   * Every Project File in the Project at `project` (an absolute path), as
   * paths relative to it with forward slashes.
   */
  files(project: string): Promise<string[]>
}

/** Skills folders, as far as finding Skills needs them. */
export interface SkillFolders {
  /**
   * The SKILL.md of each folder directly in `folder`, an absolute path;
   * none if it doesn't exist.
   */
  read(folder: string): Promise<SkillFile[]>
}
