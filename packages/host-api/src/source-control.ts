import { z } from "zod"

/** How a file in a repository changed relative to HEAD or the index. */
export const FileStatus = z.enum([
  "modified",
  "added",
  "deleted",
  "renamed",
  "untracked",
])
export type FileStatus = z.infer<typeof FileStatus>

/** One changed file in either the staged or unstaged list. */
export const ChangedFile = z.object({
  path: z.string(),
  oldPath: z.string().optional(),
  status: FileStatus,
  staged: z.boolean(),
})
export type ChangedFile = z.infer<typeof ChangedFile>

/** Snapshot of a folder's git working tree and index. */
export const RepoChanges = z.object({
  repo: z.boolean(),
  root: z.string().optional(),
  branch: z.string().nullable().optional(),
  /** True when this folder is a linked Worktree rather than the main tree. */
  worktree: z.boolean().optional(),
  /** True when the repository has no commits yet. */
  unborn: z.boolean().optional(),
  staged: z.array(ChangedFile),
  unstaged: z.array(ChangedFile),
})
export type RepoChanges = z.infer<typeof RepoChanges>

/** Old and new text for one changed file, for rendering in DiffView. */
export const FileDiff = z.object({
  path: z.string(),
  oldPath: z.string().optional(),
  oldText: z.string(),
  newText: z.string(),
  binary: z.boolean().optional(),
})
export type FileDiff = z.infer<typeof FileDiff>

/** How the Base Branch was resolved offline. */
export const BaseBranchSource = z.enum([
  "remembered",
  "remote",
  "local",
  "unresolved",
])
export type BaseBranchSource = z.infer<typeof BaseBranchSource>

/** A repository's resolved Base Branch and where it came from. */
export const BaseBranch = z.object({
  branch: z.string().nullable(),
  source: BaseBranchSource,
})
export type BaseBranch = z.infer<typeof BaseBranch>

/** Why a Worktree cannot currently be merged into its Base Branch. */
export const FinishBlocker = z.enum([
  "uncommitted",
  "receiving-dirty",
  "receiving-elsewhere",
  "base-nowhere",
  "base-missing",
  "not-worktree",
  "same-branch",
  "detached",
  "unresolved",
])
export type FinishBlocker = z.infer<typeof FinishBlocker>

export const FinishVerdict = z.enum([
  "none",
  "unresolved",
  "merged",
  "blocked",
  "ready",
])
export type FinishVerdict = z.infer<typeof FinishVerdict>

/** Single source of truth for whether a Worktree can merge into its Base Branch. */
export const FinishReport = z.object({
  verdict: FinishVerdict,
  branch: z.string().nullable(),
  base: BaseBranch,
  ahead: z.number().int().nonnegative(),
  behind: z.number().int().nonnegative(),
  uncommitted: z.number().int().nonnegative(),
  receiving: z
    .object({
      path: z.string(),
      branch: z.string().nullable(),
      clean: z.boolean(),
    })
    .nullable(),
  blockers: z.array(FinishBlocker),
})
export type FinishReport = z.infer<typeof FinishReport>

/** Result of committing staged Changes (hooks always run). */
export const CommitOutcome = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    hash: z.string(),
    subject: z.string(),
  }),
  z.object({
    ok: z.literal(false),
    error: z.string(),
  }),
])
export type CommitOutcome = z.infer<typeof CommitOutcome>

/** Result of merging a Worktree back into its Base Branch. */
export const MergeOutcome = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    mergedInto: z.string(),
    fastForward: z.boolean(),
  }),
  z.object({
    ok: z.literal(false),
    reason: z.enum(["conflict", "blocked"]),
    conflicts: z.array(z.string()).optional(),
    error: z.string(),
  }),
])
export type MergeOutcome = z.infer<typeof MergeOutcome>

/** Local branches and the currently checked-out branch of a repository. */
export const BranchList = z.object({
  current: z.string().nullable(),
  branches: z.array(z.string()),
})
export type BranchList = z.infer<typeof BranchList>

/** Details of a newly created linked Worktree. */
export const WorktreeCreated = z.object({
  path: z.string(),
  branch: z.string(),
  base: z.string().nullable(),
})
export type WorktreeCreated = z.infer<typeof WorktreeCreated>

export const SourceControlCommands = [
  z.object({ type: z.literal("read_changes"), project: z.string().min(1) }),
  z.object({
    type: z.literal("read_file_diff"),
    project: z.string().min(1),
    path: z.string().min(1),
    staged: z.boolean(),
  }),
  z.object({
    type: z.literal("stage_files"),
    project: z.string().min(1),
    paths: z.array(z.string()),
  }),
  z.object({
    type: z.literal("unstage_files"),
    project: z.string().min(1),
    paths: z.array(z.string()),
  }),
  z.object({
    type: z.literal("discard_files"),
    project: z.string().min(1),
    paths: z.array(z.string()),
  }),
  z.object({
    type: z.literal("commit_changes"),
    project: z.string().min(1),
    message: z.string(),
  }),
  z.object({
    type: z.literal("list_branches"),
    project: z.string().min(1),
  }),
  z.object({
    type: z.literal("checkout_branch"),
    project: z.string().min(1),
    branch: z.string().min(1),
  }),
  z.object({
    type: z.literal("create_worktree"),
    project: z.string().min(1),
    branch: z.string().optional(),
    from: z.string().optional(),
  }),
  z.object({ type: z.literal("read_base_branch"), project: z.string().min(1) }),
  z.object({
    type: z.literal("set_base_branch"),
    project: z.string().min(1),
    branch: z.string().nullable(),
  }),
  z.object({
    type: z.literal("read_finish_report"),
    project: z.string().min(1),
  }),
  z.object({ type: z.literal("merge_worktree"), project: z.string().min(1) }),
] as const

export const SourceControlResults = {
  read_changes: RepoChanges,
  read_file_diff: FileDiff,
  stage_files: RepoChanges,
  unstage_files: RepoChanges,
  discard_files: RepoChanges,
  commit_changes: CommitOutcome,
  list_branches: BranchList,
  checkout_branch: z.object({ branch: z.string() }),
  create_worktree: WorktreeCreated,
  read_base_branch: BaseBranch,
  set_base_branch: BaseBranch,
  read_finish_report: FinishReport,
  merge_worktree: MergeOutcome,
} as const
