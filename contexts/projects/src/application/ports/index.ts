// What the use cases need from outside, named for the need, not for what
// satisfies it.

import type { AgentFile, SkillFile } from "../../domain/index.ts"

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

/** Agents folders, as far as finding Named Agents needs them. */
export interface AgentFolders {
  /**
   * The AGENT.md of each folder directly in `folder`, an absolute path;
   * none if it doesn't exist.
   */
  read(folder: string): Promise<AgentFile[]>
}

/** One folder on the Host, as the folder browser lists it. */
export type ListedFolder = {
  /** Absolute path of the folder being listed. */
  path: string
  /** Its parent folder, or null at the filesystem root. */
  parent: string | null
  /** The Host's home directory, so a Client can show ~. */
  home: string
  /** Visible subfolder names, sorted. */
  folders: string[]
}

/** Folders on the Host, for choosing a Project and reading its branch. */
export interface HostFolders {
  /** List visible subfolders of `path`, or the Host's home when omitted. */
  list(path?: string): Promise<ListedFolder>
  /** The current git branch of `project`, or null if it is not a git repo. */
  branch(project: string): Promise<string | null>
}
