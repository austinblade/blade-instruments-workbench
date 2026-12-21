import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

import type {
  ChangedFile,
  FileDiff,
  FileStatus,
  RepoChanges,
} from "@workbench/source-control"

import type { GitRunner } from "./exec.ts"

/** Read working-tree and index status for `project`. */
export async function readChanges(
  git: GitRunner,
  project: string
): Promise<RepoChanges> {
  const top = await git(project, [
    "rev-parse",
    "--show-toplevel",
    "--git-dir",
    "--git-common-dir",
  ])
  if (top.code !== 0) {
    return { repo: false, staged: [], unstaged: [] }
  }
  const [root, rawGitDir, rawCommonDir] = top.stdout
    .trim()
    .split("\n")
    .map((line) => line.trim())
  if (!root || !rawGitDir || !rawCommonDir) {
    return { repo: false, staged: [], unstaged: [] }
  }
  const gitDir = resolve(project, rawGitDir)
  const commonDir = resolve(project, rawCommonDir)
  const worktree = gitDir !== commonDir

  const headRef = await git(root, ["symbolic-ref", "--short", "HEAD"])
  const branch = headRef.code === 0 ? headRef.stdout.trim() : null
  const headCommit = await git(root, ["rev-parse", "--verify", "HEAD"])
  const unborn = headCommit.code !== 0

  const status = await git(root, ["status", "--porcelain=v1", "-z", "-uall"])
  const { staged, unstaged } =
    status.code === 0
      ? parsePorcelainZ(status.stdout)
      : { staged: [], unstaged: [] }

  return {
    repo: true,
    root,
    branch,
    worktree,
    unborn,
    staged,
    unstaged,
  }
}

export function parsePorcelainZ(output: string): {
  staged: ChangedFile[]
  unstaged: ChangedFile[]
} {
  const staged: ChangedFile[] = []
  const unstaged: ChangedFile[] = []
  const entries = output.split("\0")
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (!entry || entry.length < 4) continue
    const x = entry[0] ?? " "
    const y = entry[1] ?? " "
    const oldPath = isRename(x, y) ? entries[++i] : undefined
    collectEntry(x, y, entry.slice(3), oldPath, staged, unstaged)
  }
  return { staged, unstaged }
}

function isRename(x: string, y: string) {
  return x === "R" || x === "C" || y === "R" || y === "C"
}

function collectEntry(
  x: string,
  y: string,
  path: string,
  oldPath: string | undefined,
  staged: ChangedFile[],
  unstaged: ChangedFile[]
) {
  if (x === "?" && y === "?") {
    unstaged.push({ path, status: "untracked", staged: false })
    return
  }
  const extra = oldPath ? { oldPath } : {}
  if (x !== " " && x !== "?") {
    staged.push({ path, ...extra, status: mapStatus(x), staged: true })
  }
  if (y !== " " && y !== "?") {
    unstaged.push({ path, ...extra, status: mapStatus(y), staged: false })
  }
}

function mapStatus(code: string): FileStatus {
  switch (code) {
    case "A":
      return "added"
    case "D":
      return "deleted"
    case "R":
    case "C":
      return "renamed"
    default:
      return "modified"
  }
}

/** Read old and new text for one changed file (staged or unstaged). */
export async function readFileDiff(
  git: GitRunner,
  project: string,
  filePath: string,
  staged: boolean
): Promise<FileDiff> {
  const top = await git(project, ["rev-parse", "--show-toplevel"])
  if (top.code !== 0) {
    throw new Error("Not a git repository")
  }
  const root = top.stdout.trim()
  const oldSpec = staged ? `HEAD:${filePath}` : `:0:${filePath}`
  const oldBuf = await readGitObject(git, root, oldSpec)
  const newBuf = staged
    ? await readGitObject(git, root, `:0:${filePath}`)
    : readWorkingFile(root, filePath)

  if (isBinary(oldBuf) || isBinary(newBuf)) {
    return {
      path: filePath,
      oldText: "",
      newText: "",
      binary: true,
    }
  }
  return {
    path: filePath,
    oldText: oldBuf ? oldBuf.toString("utf8") : "",
    newText: newBuf ? newBuf.toString("utf8") : "",
  }
}

async function readGitObject(
  git: GitRunner,
  root: string,
  spec: string
): Promise<Buffer | null> {
  const res = await git(root, ["show", spec])
  return res.code === 0 ? res.stdoutBuffer : null
}

function readWorkingFile(root: string, filePath: string): Buffer | null {
  const abs = resolve(root, filePath)
  if (!abs.startsWith(root + "/") && abs !== root) return null
  if (!existsSync(abs)) return null
  try {
    return readFileSync(abs)
  } catch {
    return null
  }
}

function isBinary(buf: Buffer | null): boolean {
  if (!buf) return false
  const limit = Math.min(buf.length, 8192)
  for (let i = 0; i < limit; i++) {
    if (buf[i] === 0) return true
  }
  return false
}
