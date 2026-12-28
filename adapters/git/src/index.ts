import type { ProcessRunner } from "@workbench/sandbox"
import type { Repository } from "@workbench/source-control"

import { isPushed, renameBranch } from "./branch-name.ts"
import { createGitRunner } from "./exec.ts"
import {
  checkoutBranch,
  commitChanges,
  discardFiles,
  stageFiles,
  unstageFiles,
} from "./mutations.ts"
import { readChanges, readFileDiff } from "./status.ts"
import {
  countUnmergedCommits,
  readHeadCommit,
  removeWorktree,
} from "./subagent.ts"
import {
  createWorktree,
  mergeInTree,
  readCommonDir,
  readFinishContext,
  readLocalBranches,
  readRemoteDefaultBranch,
  readWorktreeOf,
} from "./worktree.ts"

export { parsePorcelainZ } from "./status.ts"

/** Real git implementation of `Repository`, strictly offline via ProcessRunner. */
export function createGitRepository(
  runner: ProcessRunner,
  environment: Record<string, string | undefined> = process.env
): Repository {
  const git = createGitRunner(runner, environment)
  return {
    changes: (project) => readChanges(git, project),
    fileDiff: (project, path, staged) =>
      readFileDiff(git, project, path, staged),
    stage: (project, paths) => stageFiles(git, project, paths),
    unstage: (project, paths) => unstageFiles(git, project, paths),
    discard: (project, paths) => discardFiles(git, project, paths),
    commit: (project, message) => commitChanges(git, project, message),
    commonDir: (project) => readCommonDir(git, project),
    worktreeOf: (folder) => readWorktreeOf(git, folder),
    remoteDefaultBranch: (project) => readRemoteDefaultBranch(git, project),
    localBranches: (project) => readLocalBranches(git, project),
    checkoutBranch: (project, branch) => checkoutBranch(git, project, branch),
    isPushed: (folder, branch) => isPushed(git, folder, branch),
    renameBranch: (folder, from, to) => renameBranch(git, folder, from, to),
    createWorktree: (project, branch, from) =>
      createWorktree(git, project, branch, from),
    finishContext: (project, baseBranch) =>
      readFinishContext(git, project, baseBranch),
    mergeInTree: (receivingPath, sourceBranch, baseBranch) =>
      mergeInTree(git, receivingPath, sourceBranch, baseBranch),
    headCommit: (folder) => readHeadCommit(git, folder),
    unmergedCommits: (folder, branch) =>
      countUnmergedCommits(git, folder, branch),
    removeWorktree: (folder, path, branch) =>
      removeWorktree(git, folder, path, branch),
  }
}
