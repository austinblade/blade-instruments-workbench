import type {
  BaseBranch,
  ChangedFile,
  Command,
  CommitOutcome,
  FileDiff,
  FinishReport,
  MergeOutcome,
  RepoChanges,
  WorktreeCreated,
} from "@workbench/host-api"

export type FakeRepo = {
  branch: string | null
  branches: string[]
  worktree: boolean
  base: BaseBranch
  ahead: number
  behind: number
  staged: ChangedFile[]
  unstaged: ChangedFile[]
  diffs: Map<string, { oldText: string; newText: string }>
  nextCommitFailure?: string
  nextMergeConflict?: string[]
  merged: boolean
}

/**
 * In-memory source control state for `@web` tests: implements all 11
 * Source Control Host API commands deterministically.
 */
export class FakeSourceControl {
  private readonly home: string
  constructor(home = "/Users/me") {
    this.home = home
  }
  private resolve(path: string) {
    return path.replace(/^~(?=\/|$)/, this.home)
  }
  readonly repos = new Map<string, FakeRepo>()
  readonly createdWorktrees: Array<{
    project: string
    branch?: string
    from?: string
    path: string
  }> = []
  readonly commits: Array<{ project: string; message: string }> = []
  readonly checkedOut: Array<{ project: string; branch: string }> = []

  setRepo(
    project: string,
    init: Partial<Omit<FakeRepo, "diffs">> & {
      diffs?: Record<string, { oldText: string; newText: string }>
    } = {}
  ) {
    const branch = init.branch !== undefined ? init.branch : "main"
    const repo: FakeRepo = {
      branch,
      branches: init.branches ? [...init.branches] : branch ? [branch] : [],
      worktree: init.worktree ?? false,
      base: init.base ?? { branch: "main", source: "local" },
      ahead: init.ahead ?? 0,
      behind: init.behind ?? 0,
      staged: init.staged ? [...init.staged] : [],
      unstaged: init.unstaged ? [...init.unstaged] : [],
      diffs: new Map(Object.entries(init.diffs ?? {})),
      nextCommitFailure: init.nextCommitFailure,
      nextMergeConflict: init.nextMergeConflict,
      merged: init.merged ?? false,
    }
    this.repos.set(this.resolve(project), repo)
    return repo
  }

  getRepo(project: string) {
    return this.repos.get(this.resolve(project))
  }

  run(command: Command): unknown {
    switch (command.type) {
      case "read_changes":
        return this.changes(command.project)
      case "read_file_diff":
        return this.fileDiff(command.project, command.path)
      case "stage_files":
        return this.stage(command.project, command.paths)
      case "unstage_files":
        return this.unstage(command.project, command.paths)
      case "discard_files":
        return this.discard(command.project, command.paths)
      case "commit_changes":
        return this.commit(command.project, command.message)
      case "list_branches":
        return this.listBranches(command.project)
      case "checkout_branch":
        return this.checkoutBranch(command.project, command.branch)
      case "create_worktree":
        return this.createWorktree(
          command.project,
          command.branch,
          command.from
        )
      case "read_base_branch":
        return this.baseBranch(command.project)
      case "set_base_branch":
        return this.setBaseBranch(command.project, command.branch)
      case "read_finish_report":
        return this.finishReport(command.project)
      case "merge_worktree":
        return this.mergeWorktree(command.project)
      default:
        return undefined
    }
  }

  private changes(project: string): RepoChanges {
    const repo = this.repos.get(this.resolve(project))
    if (!repo) return { repo: false, staged: [], unstaged: [] }
    return {
      repo: true,
      root: this.resolve(project),
      branch: repo.branch,
      worktree: repo.worktree,
      unborn: false,
      staged: repo.staged.map((f) => ({ ...f })),
      unstaged: repo.unstaged.map((f) => ({ ...f })),
    }
  }

  private fileDiff(project: string, path: string): FileDiff {
    const repo = this.repos.get(this.resolve(project))
    const entry = repo?.diffs.get(path)
    return {
      path,
      oldText: entry?.oldText ?? "const before = 1\n",
      newText: entry?.newText ?? "const after = 2\n",
    }
  }

  private stage(project: string, paths: string[]): RepoChanges {
    const repo = this.repos.get(this.resolve(project))
    if (!repo) return this.changes(project)
    const toStage =
      paths.length === 0
        ? repo.unstaged
        : repo.unstaged.filter((f) => paths.includes(f.path))
    repo.unstaged = repo.unstaged.filter((f) => !toStage.includes(f))
    for (const file of toStage) {
      if (!repo.staged.some((s) => s.path === file.path)) {
        repo.staged.push({
          ...file,
          status: file.status === "untracked" ? "added" : file.status,
          staged: true,
        })
      }
    }
    return this.changes(project)
  }

  private unstage(project: string, paths: string[]): RepoChanges {
    const repo = this.repos.get(this.resolve(project))
    if (!repo) return this.changes(project)
    const toUnstage =
      paths.length === 0
        ? repo.staged
        : repo.staged.filter((f) => paths.includes(f.path))
    repo.staged = repo.staged.filter((f) => !toUnstage.includes(f))
    for (const file of toUnstage) {
      if (!repo.unstaged.some((u) => u.path === file.path)) {
        repo.unstaged.push({ ...file, staged: false })
      }
    }
    return this.changes(project)
  }

  private discard(project: string, paths: string[]): RepoChanges {
    const repo = this.repos.get(this.resolve(project))
    if (!repo) return this.changes(project)
    repo.unstaged =
      paths.length === 0
        ? []
        : repo.unstaged.filter((f) => !paths.includes(f.path))
    return this.changes(project)
  }

  private commit(project: string, message: string): CommitOutcome {
    const repo = this.repos.get(this.resolve(project))
    if (!repo) return { ok: false, error: "Not a git repository" }
    if (repo.nextCommitFailure) {
      const error = repo.nextCommitFailure
      repo.nextCommitFailure = undefined
      return { ok: false, error }
    }
    repo.staged = []
    repo.ahead += 1
    this.commits.push({ project: this.resolve(project), message })
    return {
      ok: true,
      hash: "abc1234",
      subject: message.split("\n")[0] ?? message,
    }
  }

  private listBranches(project: string) {
    const repo = this.repos.get(this.resolve(project))
    if (!repo) return { current: null, branches: [] }
    return { current: repo.branch, branches: [...repo.branches] }
  }

  private checkoutBranch(project: string, branch: string) {
    const resolved = this.resolve(project)
    const repo = this.repos.get(resolved)
    if (repo) repo.branch = branch
    this.checkedOut.push({ project: resolved, branch })
    return { branch }
  }

  private createWorktree(
    project: string,
    branch?: string,
    from?: string
  ): WorktreeCreated {
    const resolved = this.resolve(project)
    const chosen = branch?.trim() || "wb/calm-ridge"
    const slug = chosen.replace(/[^a-zA-Z0-9._-]+/g, "-")
    const path = `${resolved}-wt-${slug}`
    this.createdWorktrees.push({
      project: resolved,
      branch: chosen,
      from,
      path,
    })
    const parent = this.repos.get(resolved)
    const base = from ?? parent?.base.branch ?? "main"
    this.setRepo(path, {
      branch: chosen,
      worktree: true,
      base: { branch: base, source: "local" },
    })
    return { path, branch: chosen, base }
  }

  private baseBranch(project: string): BaseBranch {
    return (
      this.repos.get(this.resolve(project))?.base ?? {
        branch: null,
        source: "unresolved",
      }
    )
  }

  private setBaseBranch(project: string, branch: string | null): BaseBranch {
    const repo = this.repos.get(this.resolve(project))
    if (!repo) return { branch: null, source: "unresolved" }
    repo.base = branch
      ? { branch, source: "remembered" }
      : { branch: "main", source: "local" }
    return repo.base
  }

  private finishReport(project: string): FinishReport {
    const resolved = this.resolve(project)
    const repo = this.repos.get(resolved)
    if (!repo) {
      return {
        verdict: "none",
        branch: null,
        base: { branch: null, source: "unresolved" },
        ahead: 0,
        behind: 0,
        uncommitted: 0,
        receiving: null,
        blockers: [],
      }
    }
    const uncommitted = repo.staged.length + repo.unstaged.length
    if (repo.merged) {
      return {
        verdict: "merged",
        branch: repo.branch,
        base: repo.base,
        ahead: 0,
        behind: repo.behind,
        uncommitted,
        receiving: { path: resolved, branch: repo.base.branch, clean: true },
        blockers: [],
      }
    }
    const blockers =
      uncommitted > 0 ? (["uncommitted"] as const) : ([] as const)
    const verdict = !repo.base.branch
      ? "unresolved"
      : repo.branch === repo.base.branch
        ? "none"
        : blockers.length > 0
          ? "blocked"
          : "ready"
    return {
      verdict,
      branch: repo.branch,
      base: repo.base,
      ahead: repo.ahead,
      behind: repo.behind,
      uncommitted,
      receiving: {
        path: "/Users/me/dev/tally",
        branch: repo.base.branch,
        clean: true,
      },
      blockers: [...blockers],
    }
  }

  private mergeWorktree(project: string): MergeOutcome {
    const repo = this.repos.get(this.resolve(project))
    if (!repo || !repo.base.branch) {
      return { ok: false, reason: "blocked", error: "Not ready to merge" }
    }
    if (repo.nextMergeConflict) {
      const conflicts = repo.nextMergeConflict
      repo.nextMergeConflict = undefined
      return {
        ok: false,
        reason: "conflict",
        conflicts,
        error: "Merge aborted due to conflicts",
      }
    }
    repo.merged = true
    repo.ahead = 0
    return { ok: true, mergedInto: repo.base.branch, fastForward: true }
  }
}
