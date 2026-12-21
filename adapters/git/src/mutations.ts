import { rmSync } from "node:fs"
import { resolve, sep } from "node:path"

import type { CommitOutcome } from "@workbench/source-control"

import type { GitRunner } from "./exec.ts"
import { readChanges } from "./status.ts"

async function repoRoot(git: GitRunner, project: string): Promise<string> {
  const top = await git(project, ["rev-parse", "--show-toplevel"])
  if (top.code !== 0) throw new Error("Not a git repository")
  return top.stdout.trim()
}

export async function stageFiles(
  git: GitRunner,
  project: string,
  paths: string[]
) {
  const root = await repoRoot(git, project)
  const args =
    paths.length === 0 ? ["add", "-A"] : ["add", "-A", "--", ...paths]
  const res = await git(root, args)
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || "Failed to stage files")
  }
}

export async function unstageFiles(
  git: GitRunner,
  project: string,
  paths: string[]
) {
  const root = await repoRoot(git, project)
  const hasHead =
    (await git(root, ["rev-parse", "--verify", "HEAD"])).code === 0
  if (!hasHead) {
    const args =
      paths.length === 0
        ? ["rm", "-r", "--cached", "."]
        : ["rm", "--cached", "--", ...paths]
    const res = await git(root, args)
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || "Failed to unstage files")
    }
    return
  }
  const args =
    paths.length === 0
      ? ["reset", "HEAD", "--"]
      : ["reset", "HEAD", "--", ...paths]
  const res = await git(root, args)
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || "Failed to unstage files")
  }
}

export async function discardFiles(
  git: GitRunner,
  project: string,
  paths: string[]
) {
  const root = await repoRoot(git, project)
  const current = await readChanges(git, root)
  const targets =
    paths.length === 0
      ? current.unstaged
      : current.unstaged.filter((file) => paths.includes(file.path))

  const tracked = targets
    .filter((file) => file.status !== "untracked")
    .map((file) => file.path)
  const untracked = targets
    .filter((file) => file.status === "untracked")
    .map((file) => file.path)

  if (tracked.length > 0) {
    const res = await git(root, ["checkout", "--", ...tracked])
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || "Failed to discard tracked files")
    }
  }
  for (const rel of untracked) {
    const abs = resolve(root, rel)
    if (!abs.startsWith(root + sep)) continue
    rmSync(abs, { recursive: true, force: true })
  }
}

export async function commitChanges(
  git: GitRunner,
  project: string,
  message: string
): Promise<CommitOutcome> {
  const root = await repoRoot(git, project)
  const res = await git(root, ["commit", "-m", message])
  if (res.code !== 0) {
    const detail = [res.stderr.trim(), res.stdout.trim()]
      .filter(Boolean)
      .join("\n")
    return { ok: false, error: detail || "Commit failed" }
  }
  const head = await git(root, ["log", "-1", "--format=%H%n%s"])
  const [hash = "", subject = message.split("\n")[0] ?? message] = head.stdout
    .trim()
    .split("\n")
  return { ok: true, hash, subject }
}

export async function checkoutBranch(
  git: GitRunner,
  project: string,
  branch: string
): Promise<void> {
  const root = await repoRoot(git, project)
  const res = await git(root, ["checkout", branch])
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || `Failed to switch to ${branch}`)
  }
}
