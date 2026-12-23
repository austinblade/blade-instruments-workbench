export type {
  ChangedFile,
  CommitOutcome,
  FileDiff,
  FileStatus,
  MergeOutcome,
  RepoChanges,
} from "@workbench/host-api"
export {
  createSourceControl,
  type SourceControl,
} from "./application/source-control.ts"
export type {
  BaseBranchStore,
  FinishContext,
  Repository,
} from "./application/ports/index.ts"
export { generateBranchName, resolveBaseBranch } from "./domain/base-branch.ts"
export { evaluateFinishReport } from "./domain/finish.ts"
export type { SubagentWorktrees } from "./application/subagent-worktrees.ts"
export {
  subagentBranchName,
  type SubagentMergeOutcome,
  type SubagentWorktree,
} from "./domain/subagent-worktree.ts"
