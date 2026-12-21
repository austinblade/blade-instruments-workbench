// What the use cases need from outside, named for the need, not for what
// satisfies it.

/** A Project's folder, as far as finding its files needs it. */
export interface ProjectFolder {
  /**
   * Every Project File in the Project at `project` (an absolute path), as
   * paths relative to it with forward slashes.
   */
  files(project: string): Promise<string[]>
}
