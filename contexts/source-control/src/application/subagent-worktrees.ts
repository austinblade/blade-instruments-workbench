import {
  describeRefusedMerge,
  subagentBranchName,
  type SubagentMergeOutcome,
  type SubagentWorktree,
} from "../domain/subagent-worktree.ts"
import type { Repository } from "./ports/index.ts"

/** The Subagent Worktree use cases (CONTEXT.md, "Subagent Worktree"). */
export type SubagentWorktrees = {
  /**
   * Make a Subagent Worktree of `folder`'s repository, branched from
   * `folder`'s current branch (its HEAD commit if detached), on a branch
   * named for `name`. Null when `folder` is in no repository, or in one with
   * no commits: the Subagent then works in `folder` itself.
   */
  createSubagentWorktree(
    folder: string,
    name: string
  ): Promise<SubagentWorktree | null>
  /**
   * Commit everything uncommitted in the Subagent Worktree at `path` with
   * `message`, merge its branch into `folder`'s current branch, then remove
   * the Worktree and its branch. A merge git refuses is aborted, and the
   * Worktree kept; a Worktree that can't be removed after its merge is a
   * warning, not a failure, as the merge happened.
   */
  mergeSubagentWorktree(
    path: string,
    folder: string,
    message: string
  ): Promise<SubagentMergeOutcome>
}

export function createSubagentWorktrees(
  repository: Repository,
  random?: () => number
): SubagentWorktrees {
  const remove = async (
    folder: string,
    path: string,
    branch: string,
    merged: { merged: boolean; fastForward: boolean }
  ): Promise<SubagentMergeOutcome> => {
    try {
      await repository.removeWorktree(folder, path, branch)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      const warning = `The Worktree at ${path} could not be removed, so it is still there: ${reason}`
      return { ok: true, ...merged, warning }
    }
    return { ok: true, ...merged }
  }

  /** Commit all of the Worktree's Changes; an error sentence if it can't. */
  const commitAll = async (
    path: string,
    message: string
  ): Promise<string | null> => {
    const changes = await repository.changes(path)
    if (changes.staged.length + changes.unstaged.length === 0) return null
    await repository.stage(path, [])
    const committed = await repository.commit(path, message)
    return committed.ok
      ? null
      : `Could not commit the Worktree's Changes, so it was kept: ${committed.error}`
  }

  return {
    async createSubagentWorktree(folder, name) {
      const changes = await repository.changes(folder)
      if (!changes.repo || changes.unborn) return null
      const from = changes.branch ?? (await repository.headCommit(folder))
      if (!from) return null
      const taken = await repository.localBranches(folder)
      const branch = subagentBranchName(name, taken, random)
      return repository.createWorktree(folder, branch, from)
    },

    async mergeSubagentWorktree(path, folder, message) {
      const trimmed = message.trim()
      if (!trimmed) return { ok: false, error: "The commit message is empty." }
      const [own, receiving] = await Promise.all([
        repository.changes(path),
        repository.changes(folder),
      ])
      const [ownRepo, receivingRepo] = await Promise.all([
        repository.commonDir(path),
        repository.commonDir(folder),
      ])
      if (!own.worktree || !own.branch || !ownRepo) {
        return { ok: false, error: `${path} is not a Worktree on a branch.` }
      }
      if (ownRepo !== receivingRepo || own.root === receiving.root) {
        return {
          ok: false,
          error: `${folder} is not another tree of ${path}'s repository.`,
        }
      }
      const uncommitted = await commitAll(path, trimmed)
      if (uncommitted) return { ok: false, error: uncommitted }

      const branch = own.branch
      if ((await repository.unmergedCommits(folder, branch)) === 0) {
        return remove(folder, path, branch, {
          merged: false,
          fastForward: false,
        })
      }
      const outcome = await repository.mergeInTree(
        folder,
        branch,
        receiving.branch ?? "HEAD"
      )
      if (!outcome.ok) {
        return {
          ok: false,
          error: describeRefusedMerge(outcome, branch, folder),
        }
      }
      return remove(folder, path, branch, {
        merged: true,
        fastForward: outcome.fastForward,
      })
    },
  }
}
