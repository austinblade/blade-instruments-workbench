import type { HostFolders } from "./ports/index.ts"

/**
 * List the visible subfolders of `path` on the Host, or the Host's home
 * when `path` is omitted.
 */
export function browseFolders(folders: HostFolders, path?: string) {
  return folders.list(path)
}

/**
 * The current git branch of `project`, or null when `project` is not a
 * git repository.
 */
export function projectBranch(folders: HostFolders, project: string) {
  return folders.branch(project)
}
