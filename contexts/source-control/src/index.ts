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
