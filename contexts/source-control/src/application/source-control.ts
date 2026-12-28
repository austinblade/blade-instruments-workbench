import type {
  BaseBranch,
  BranchList,
  CommitOutcome,
  FileDiff,
  FinishReport,
  MergeOutcome,
  RepoChanges,
  WorktreeCreated,
} from "@workbench/host-api"

import { generateBranchName, resolveBaseBranch } from "../domain/base-branch.ts"
import { evaluateFinishReport } from "../domain/finish.ts"
import type { BaseBranchStore, Repository } from "./ports/index.ts"
import {
  createSubagentWorktrees,
  type SubagentWorktrees,
} from "./subagent-worktrees.ts"
import { createWorktreeNaming, type WorktreeNaming } from "./worktree-naming.ts"

export type SourceControl = {
  readChanges(project: string): Promise<RepoChanges>
  readFileDiff(
    project: string,
    path: string,
    staged: boolean
  ): Promise<FileDiff>
  stage(project: string, paths: string[]): Promise<RepoChanges>
  unstage(project: string, paths: string[]): Promise<RepoChanges>
  discard(project: string, paths: string[]): Promise<RepoChanges>
  commit(project: string, message: string): Promise<CommitOutcome>
  readBaseBranch(project: string): Promise<BaseBranch>
  setBaseBranch(project: string, branch: string | null): Promise<BaseBranch>
  listBranches(project: string): Promise<BranchList>
  checkoutBranch(project: string, branch: string): Promise<{ branch: string }>
  createWorktree(
    project: string,
    branch?: string,
    from?: string
  ): Promise<WorktreeCreated>
  readFinishReport(project: string): Promise<FinishReport>
  mergeWorktree(project: string): Promise<MergeOutcome>
} & SubagentWorktrees &
  WorktreeNaming

export function createSourceControl(deps: {
  repository: Repository
  baseBranches: BaseBranchStore
  random?: () => number
}): SourceControl {
  const { repository, baseBranches, random } = deps

  const readBaseBranch = async (project: string): Promise<BaseBranch> => {
    const key = await repository.commonDir(project)
    if (!key) return { branch: null, source: "unresolved" }
    const remembered = baseBranches.get(key)
    const [remoteDefault, localBranches] = await Promise.all([
      repository.remoteDefaultBranch(project),
      repository.localBranches(project),
    ])
    return resolveBaseBranch({ remembered, remoteDefault, localBranches })
  }

  const readFinishReport = async (project: string): Promise<FinishReport> => {
    const base = await readBaseBranch(project)
    const ctx = await repository.finishContext(project, base.branch)
    return evaluateFinishReport(ctx, base)
  }

  return {
    ...createSubagentWorktrees(repository, random),
    ...createWorktreeNaming(repository, baseBranches),
    readChanges: (project) => repository.changes(project),
    readFileDiff: (project, path, staged) =>
      repository.fileDiff(project, path, staged),

    async stage(project, paths) {
      await repository.stage(project, paths)
      return repository.changes(project)
    },

    async unstage(project, paths) {
      await repository.unstage(project, paths)
      return repository.changes(project)
    },

    async discard(project, paths) {
      await repository.discard(project, paths)
      return repository.changes(project)
    },

    async commit(project, message) {
      const trimmed = message.trim()
      if (!trimmed) {
        return { ok: false, error: "Commit message cannot be empty." }
      }
      return repository.commit(project, trimmed)
    },

    readBaseBranch,

    async setBaseBranch(project, branch) {
      const key = await repository.commonDir(project)
      if (!key) throw new Error("Not a git repository")
      const normalized = branch?.trim() || null
      baseBranches.set(key, normalized)
      return readBaseBranch(project)
    },

    async listBranches(project) {
      const [changes, branches] = await Promise.all([
        repository.changes(project),
        repository.localBranches(project),
      ])
      return { current: changes.branch ?? null, branches }
    },

    async checkoutBranch(project, branch) {
      await repository.checkoutBranch(project, branch)
      return { branch }
    },

    async createWorktree(project, branch, explicitFrom) {
      const base = await readBaseBranch(project)
      const localBranches = await repository.localBranches(project)
      const chosen = branch?.trim() || generateBranchName(localBranches, random)
      const requested = explicitFrom?.trim()
      const from =
        requested && localBranches.includes(requested)
          ? requested
          : base.branch && localBranches.includes(base.branch)
            ? base.branch
            : null
      const created = await repository.createWorktree(project, chosen, from)
      return {
        path: created.path,
        branch: created.branch,
        base: from,
      }
    },

    readFinishReport,

    async mergeWorktree(project) {
      const report = await readFinishReport(project)
      if (report.verdict === "merged" && report.base.branch) {
        return {
          ok: true,
          mergedInto: report.base.branch,
          fastForward: true,
        }
      }
      if (
        report.verdict !== "ready" ||
        !report.branch ||
        !report.base.branch ||
        !report.receiving
      ) {
        return {
          ok: false,
          reason: "blocked",
          error: describeBlockers(report),
        }
      }
      return repository.mergeInTree(
        report.receiving.path,
        report.branch,
        report.base.branch
      )
    },
  }
}

function describeBlockers(report: FinishReport): string {
  if (report.blockers.includes("uncommitted")) {
    return "Commit or discard uncommitted Changes before finishing."
  }
  if (report.blockers.includes("receiving-dirty")) {
    return "The receiving tree has uncommitted Changes."
  }
  if (report.blockers.includes("receiving-elsewhere")) {
    return `Switch the receiving tree to ${report.base.branch ?? "its Base Branch"} before finishing.`
  }
  if (report.blockers.includes("unresolved")) {
    return "Choose a Base Branch before finishing."
  }
  if (report.blockers.includes("not-worktree")) {
    return "This Session is not running in a linked Worktree."
  }
  return "This Worktree is not ready to merge."
}
