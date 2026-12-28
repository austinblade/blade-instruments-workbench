import type {
  CommitOutcome,
  FileDiff,
  MergeOutcome,
  RepoChanges,
} from "@workbench/host-api"

import type { FinishContext } from "../../domain/finish.ts"

export type { FinishContext }

/**
 * Port implemented by `adapters/git`: all git operations for a repository,
 * strictly offline and run through the Process Runner.
 */
export type Repository = {
  changes(project: string): Promise<RepoChanges>
  fileDiff(project: string, path: string, staged: boolean): Promise<FileDiff>
  stage(project: string, paths: string[]): Promise<void>
  unstage(project: string, paths: string[]): Promise<void>
  discard(project: string, paths: string[]): Promise<void>
  commit(project: string, message: string): Promise<CommitOutcome>
  commonDir(project: string): Promise<string | null>
  /** If `folder` is a linked Worktree: its main tree, and its branch. */
  worktreeOf(
    folder: string
  ): Promise<{ repository: string; branch: string } | null>
  remoteDefaultBranch(project: string): Promise<string | null>
  localBranches(project: string): Promise<string[]>
  checkoutBranch(project: string, branch: string): Promise<void>
  /** Whether a remote has `branch`, as the repository last knew. */
  isPushed(folder: string, branch: string): Promise<boolean>
  /** Rename `from` to `to`, checked out or not. Throws if `to` is taken. */
  renameBranch(folder: string, from: string, to: string): Promise<void>
  createWorktree(
    project: string,
    branch: string,
    from: string | null
  ): Promise<{ path: string; branch: string }>
  finishContext(
    project: string,
    baseBranch: string | null
  ): Promise<FinishContext>
  mergeInTree(
    receivingPath: string,
    sourceBranch: string,
    baseBranch: string
  ): Promise<MergeOutcome>
  /** The commit `folder`'s HEAD is on, or null without one. */
  headCommit(folder: string): Promise<string | null>
  /** How many commits `branch` has that `folder`'s HEAD does not. */
  unmergedCommits(folder: string, branch: string): Promise<number>
  /**
   * Remove the Worktree at `path` and delete its `branch`, from `folder`,
   * another tree of the same repository. Refuses (throws) if the Worktree
   * has uncommitted Changes or `branch` is not merged into `folder`'s HEAD.
   */
  removeWorktree(folder: string, path: string, branch: string): Promise<void>
}

/** Remembers a person's chosen Base Branch override per canonical repo key. */
export type BaseBranchStore = {
  get(repoKey: string): string | null
  set(repoKey: string, branch: string | null): void
}
