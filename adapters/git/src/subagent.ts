import type { GitRunner } from "./exec.ts"

/** The commit `folder`'s HEAD is on, or null without one. */
export async function readHeadCommit(
  git: GitRunner,
  folder: string
): Promise<string | null> {
  const res = await git(folder, ["rev-parse", "--verify", "--quiet", "HEAD"])
  return res.code === 0 ? res.stdout.trim() || null : null
}

/** How many commits `branch` has that `folder`'s HEAD does not. */
export async function countUnmergedCommits(
  git: GitRunner,
  folder: string,
  branch: string
): Promise<number> {
  const res = await git(folder, [
    "rev-list",
    "--count",
    `HEAD..refs/heads/${branch}`,
  ])
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || `No branch ${branch}`)
  }
  return Number.parseInt(res.stdout.trim(), 10) || 0
}

/**
 * Remove the Worktree at `path`, then delete `branch`, both from `folder`.
 * Never forced: git refuses a Worktree with Changes and an unmerged branch.
 */
export async function removeWorktree(
  git: GitRunner,
  folder: string,
  path: string,
  branch: string
): Promise<void> {
  const removed = await git(folder, ["worktree", "remove", "--", path])
  if (removed.code !== 0) {
    throw new Error(removed.stderr.trim() || "Failed to remove the Worktree")
  }
  const deleted = await git(folder, ["branch", "-d", "--", branch])
  if (deleted.code !== 0) {
    throw new Error(deleted.stderr.trim() || `Failed to delete ${branch}`)
  }
}
