import type {
  BaseBranch,
  FinishBlocker,
  FinishReport,
} from "@workbench/host-api"

/** Raw git facts needed to evaluate whether a Worktree can finish. */
export type FinishContext = {
  repo: boolean
  worktree: boolean
  branch: string | null
  ahead: number
  behind: number
  uncommitted: number
  baseExists: boolean
  merged: boolean
  receiving: {
    path: string
    branch: string | null
    clean: boolean
  } | null
}

/**
 * Compute the single-source-of-truth FinishReport from raw git facts and the
 * resolved Base Branch.
 */
export function evaluateFinishReport(
  ctx: FinishContext,
  base: BaseBranch
): FinishReport {
  if (!ctx.repo) {
    return emptyReport(base, ctx, "none", [])
  }
  if (!ctx.branch) {
    return emptyReport(base, ctx, "blocked", ["detached"])
  }
  if (!base.branch) {
    return emptyReport(base, ctx, "unresolved", ["unresolved"])
  }
  if (ctx.branch === base.branch) {
    return emptyReport(base, ctx, "none", ["same-branch"])
  }
  if (ctx.merged && ctx.ahead === 0) {
    return {
      verdict: "merged",
      branch: ctx.branch,
      base,
      ahead: 0,
      behind: ctx.behind,
      uncommitted: ctx.uncommitted,
      receiving: ctx.receiving,
      blockers: [],
    }
  }

  const blockers: FinishBlocker[] = []
  if (!ctx.worktree) blockers.push("not-worktree")
  if (!ctx.baseExists) blockers.push("base-missing")
  if (ctx.uncommitted > 0) blockers.push("uncommitted")
  if (!ctx.receiving) {
    blockers.push("base-nowhere")
  } else {
    if (ctx.receiving.branch !== base.branch) {
      blockers.push("receiving-elsewhere")
    }
    if (!ctx.receiving.clean) {
      blockers.push("receiving-dirty")
    }
  }

  return {
    verdict: blockers.length > 0 ? "blocked" : "ready",
    branch: ctx.branch,
    base,
    ahead: ctx.ahead,
    behind: ctx.behind,
    uncommitted: ctx.uncommitted,
    receiving: ctx.receiving,
    blockers,
  }
}

function emptyReport(
  base: BaseBranch,
  ctx: FinishContext,
  verdict: FinishReport["verdict"],
  blockers: FinishBlocker[]
): FinishReport {
  return {
    verdict,
    branch: ctx.branch,
    base,
    ahead: ctx.ahead,
    behind: ctx.behind,
    uncommitted: ctx.uncommitted,
    receiving: ctx.receiving,
    blockers,
  }
}
