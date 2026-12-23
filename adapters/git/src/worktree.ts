import { existsSync, mkdirSync, realpathSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"

import type { FinishContext, MergeOutcome } from "@workbench/source-control"

import type { GitRunner } from "./exec.ts"
import { readChanges } from "./status.ts"

export async function readCommonDir(
  git: GitRunner,
  project: string
): Promise<string | null> {
  const res = await git(project, ["rev-parse", "--git-common-dir"])
  if (res.code !== 0) return null
  const abs = resolve(project, res.stdout.trim())
  try {
    return realpathSync(abs)
  } catch {
    return abs
  }
}

/**
 * If `folder` is in a linked Worktree, its repository's main working tree
 * and the branch it is on (its folder's name if detached); else null. The
 * main tree, a submodule and a bare repository's trees are not.
 */
export async function readWorktreeOf(
  git: GitRunner,
  folder: string
): Promise<{ repository: string; branch: string } | null> {
  const dirs = await git(folder, ["rev-parse", "--git-dir", "--git-common-dir"])
  if (dirs.code !== 0) return null
  const [own, common] = dirs.stdout
    .trim()
    .split("\n")
    .map((line) => safeRealpath(resolve(folder, line.trim())))
  if (!own || !common || own === common || basename(common) !== ".git")
    return null
  const current = await git(folder, ["branch", "--show-current"])
  const branch = current.code === 0 ? current.stdout.trim() : ""
  return { repository: dirname(common), branch: branch || basename(folder) }
}

export async function readRemoteDefaultBranch(
  git: GitRunner,
  project: string
): Promise<string | null> {
  const res = await git(project, [
    "symbolic-ref",
    "--short",
    "refs/remotes/origin/HEAD",
  ])
  if (res.code !== 0) return null
  const ref = res.stdout.trim()
  return ref.startsWith("origin/") ? ref.slice("origin/".length) : ref || null
}

export async function readLocalBranches(
  git: GitRunner,
  project: string
): Promise<string[]> {
  const res = await git(project, [
    "for-each-ref",
    "--format=%(refname:short)",
    "refs/heads",
  ])
  if (res.code !== 0) return []
  return res.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
}

export async function createWorktree(
  git: GitRunner,
  project: string,
  branch: string,
  from: string | null
): Promise<{ path: string; branch: string }> {
  const root = await readMainTree(git, project)
  const container = join(dirname(root), ".worktrees")
  mkdirSync(container, { recursive: true })

  const slug = branch.replace(/[^a-zA-Z0-9._-]+/g, "-")
  const repoName = basename(root)
  let dest = join(container, `${repoName}-${slug}`)
  for (let suffix = 2; existsSync(dest); suffix++) {
    dest = join(container, `${repoName}-${slug}-${suffix}`)
  }

  const args = ["worktree", "add", "-b", branch, dest]
  if (from) args.push(from)
  const res = await git(root, args)
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || "Failed to create Worktree")
  }
  return { path: realpathSync(dest), branch }
}

/**
 * The repository's main working tree, even from one of its linked
 * Worktrees: a new Worktree goes beside it, never inside another's
 * `.worktrees`. A bare repository has none, so its own tree stands in.
 */
async function readMainTree(git: GitRunner, project: string) {
  const top = await git(project, ["rev-parse", "--show-toplevel"])
  if (top.code !== 0) throw new Error("Not a git repository")
  const common = await readCommonDir(git, project)
  if (common && basename(common) === ".git") return dirname(common)
  return realpathSync(top.stdout.trim())
}

type ListedWorktree = {
  path: string
  branch: string | null
}

async function listWorktrees(
  git: GitRunner,
  project: string
): Promise<ListedWorktree[]> {
  const res = await git(project, ["worktree", "list", "--porcelain"])
  if (res.code !== 0) return []
  const items: ListedWorktree[] = []
  let current: ListedWorktree | null = null
  for (const line of res.stdout.split("\n")) {
    if (line.startsWith("worktree ")) {
      if (current) items.push(current)
      const raw = line.slice("worktree ".length).trim()
      current = { path: safeRealpath(raw), branch: null }
    } else if (line.startsWith("branch refs/heads/") && current) {
      current.branch = line.slice("branch refs/heads/".length).trim()
    }
  }
  if (current) items.push(current)
  return items
}

export async function readFinishContext(
  git: GitRunner,
  project: string,
  baseBranch: string | null
): Promise<FinishContext> {
  const state = await readChanges(git, project)
  if (!state.repo || !state.root) return notRepoContext()
  const root = safeRealpath(state.root)
  const local = await readLocalBranches(git, root)
  const baseExists = Boolean(baseBranch && local.includes(baseBranch))
  const divergence = await readDivergence(
    git,
    root,
    state.branch ?? null,
    baseBranch,
    baseExists
  )
  const receiving = await findReceivingTree(git, root, baseBranch)

  return {
    repo: true,
    worktree: Boolean(state.worktree),
    branch: state.branch ?? null,
    ahead: divergence.ahead,
    behind: divergence.behind,
    uncommitted: state.staged.length + state.unstaged.length,
    baseExists,
    merged: divergence.merged,
    receiving,
  }
}

function notRepoContext(): FinishContext {
  return {
    repo: false,
    worktree: false,
    branch: null,
    ahead: 0,
    behind: 0,
    uncommitted: 0,
    baseExists: false,
    merged: false,
    receiving: null,
  }
}

async function readDivergence(
  git: GitRunner,
  root: string,
  branch: string | null,
  baseBranch: string | null,
  baseExists: boolean
) {
  if (!baseBranch || !baseExists || !branch || branch === baseBranch) {
    return { ahead: 0, behind: 0, merged: false }
  }
  const counts = await git(root, [
    "rev-list",
    "--left-right",
    "--count",
    `${baseBranch}...HEAD`,
  ])
  const [b = "0", a = "0"] =
    counts.code === 0 ? counts.stdout.trim().split(/\s+/) : []
  const anc = await git(root, [
    "merge-base",
    "--is-ancestor",
    "HEAD",
    baseBranch,
  ])
  return {
    ahead: Number.parseInt(a, 10) || 0,
    behind: Number.parseInt(b, 10) || 0,
    merged: anc.code === 0,
  }
}

async function findReceivingTree(
  git: GitRunner,
  root: string,
  baseBranch: string | null
): Promise<FinishContext["receiving"]> {
  const trees = await listWorktrees(git, root)
  const others = trees.filter((tree) => tree.path !== root)
  const chosen =
    (baseBranch ? others.find((t) => t.branch === baseBranch) : undefined) ??
    others[0] ??
    null
  if (!chosen) return null
  const recChanges = await readChanges(git, chosen.path)
  return {
    path: chosen.path,
    branch: chosen.branch,
    clean: recChanges.staged.length === 0 && recChanges.unstaged.length === 0,
  }
}

export async function mergeInTree(
  git: GitRunner,
  receivingPath: string,
  sourceBranch: string,
  baseBranch: string
): Promise<MergeOutcome> {
  const before = (await git(receivingPath, ["rev-parse", "HEAD"])).stdout.trim()
  const res = await git(receivingPath, [
    "merge",
    "--no-edit",
    "--",
    sourceBranch,
  ])
  if (res.code === 0) {
    const parents = await git(receivingPath, [
      "rev-list",
      "--parents",
      "-n",
      "1",
      "HEAD",
    ])
    const after = (
      await git(receivingPath, ["rev-parse", "HEAD"])
    ).stdout.trim()
    const parentCount = parents.stdout.trim().split(/\s+/).length - 1
    return {
      ok: true,
      mergedInto: baseBranch,
      fastForward: after === before || parentCount <= 1,
    }
  }

  const unmerged = await git(receivingPath, [
    "diff",
    "--name-only",
    "--diff-filter=U",
  ])
  const conflicts = unmerged.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
  await git(receivingPath, ["merge", "--abort"])
  const detail = [res.stderr.trim(), res.stdout.trim()]
    .filter(Boolean)
    .join("\n")
  return {
    ok: false,
    reason: "conflict",
    conflicts,
    error: detail || "Merge aborted due to conflicts",
  }
}

function safeRealpath(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}
