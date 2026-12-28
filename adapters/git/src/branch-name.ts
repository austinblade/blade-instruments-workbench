import type { GitRunner } from "./exec.ts"

/**
 * Whether `branch` was ever pushed, as this repository knows it: a remote
 * has a branch of its name, or it follows a remote's branch.
 */
export async function isPushed(
  git: GitRunner,
  folder: string,
  branch: string
): Promise<boolean> {
  const refs = await git(folder, [
    "for-each-ref",
    "--format=%(refname) %(upstream)",
    `refs/heads/${branch}`,
    "refs/remotes",
  ])
  if (refs.code !== 0) {
    throw new Error(refs.stderr.trim() || "Failed to read branches")
  }
  return refs.stdout.split("\n").some((line) => {
    const [ref = "", upstream = ""] = line.split(" ")
    return ref.startsWith("refs/remotes/")
      ? ref.endsWith(`/${branch}`)
      : upstream.startsWith("refs/remotes/")
  })
}

/** Rename `from` to `to`, wherever it is checked out. Never forced. */
export async function renameBranch(
  git: GitRunner,
  folder: string,
  from: string,
  to: string
): Promise<void> {
  const res = await git(folder, ["branch", "-m", "--", from, to])
  if (res.code !== 0) {
    throw new Error(res.stderr.trim() || `Failed to rename ${from}`)
  }
}
