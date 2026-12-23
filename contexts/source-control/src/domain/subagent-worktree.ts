import type { MergeOutcome } from "@workbench/host-api"

/** A Subagent Worktree as it was made: where it is, and its branch. */
export type SubagentWorktree = { path: string; branch: string }

/** How merging a Subagent Worktree back into its folder went. */
export type SubagentMergeOutcome =
  | {
      ok: true
      /** False when the Worktree had nothing beyond its base: only removed. */
      merged: boolean
      fastForward: boolean
      /** Said when the merge happened but its Worktree is still there. */
      warning?: string
    }
  | { ok: false; error: string }

const SHORT = "abcdefghijklmnopqrstuvwxyz0123456789"

/**
 * A Subagent Worktree's branch, `subagent/<name>-<short>`: the Agent's name
 * as a ref-safe slug, and four random characters, never one in `taken`.
 */
export function subagentBranchName(
  name: string,
  taken: readonly string[] = [],
  random: () => number = Math.random
): string {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "agent"
  const takenSet = new Set(taken)
  const short = (length: number) =>
    Array.from(
      { length },
      () => SHORT[Math.floor(random() * SHORT.length)] ?? "0"
    ).join("")
  for (let length = 4; ; length++) {
    for (let attempt = 0; attempt < 16; attempt++) {
      const candidate = `subagent/${slug}-${short(length)}`
      if (!takenSet.has(candidate)) return candidate
    }
  }
}

/** A plain sentence for a merge of `branch` into `folder` that git refused. */
export function describeRefusedMerge(
  outcome: Extract<MergeOutcome, { ok: false }>,
  branch: string,
  folder: string
): string {
  const conflicts = outcome.conflicts ?? []
  if (conflicts.length > 0) {
    return `Merging ${branch} into ${folder} conflicts in ${conflicts.join(", ")}, so it was aborted and the Worktree kept.`
  }
  const reason = outcome.error.split("\n")[0]?.trim()
  return `git refused to merge ${branch} into ${folder}${reason ? ` (${reason})` : ""}, so the Worktree was kept.`
}
