import { realpathSync } from "node:fs"
import { dirname, join } from "node:path"

import { expect, test } from "vitest"

import { runGit } from "./git.ts"
import { World } from "./world.ts"

/*
 * Under review-and-finish-changes.feature's Rule "Starting a Session in a
 * git Project defaults to a new Worktree": a Worktree is always cut beside
 * the repository, whichever of its trees the Project is.
 */

test("a Worktree created from a Worktree sits beside the repository, not inside the first", async () => {
  const w = new World()
  try {
    const project = w.project("~/dev/tally")
    await runGit(project, ["init", "--quiet", "-b", "main"], w.home)
    await runGit(
      project,
      ["commit", "--quiet", "--allow-empty", "-m", "Initial"],
      w.home
    )
    const client = await w.mine()
    const first = await client.createWorktree(project, "first")
    const second = await client.createWorktree(first.path, "second")
    const beside = join(dirname(realpathSync(project)), ".worktrees")
    expect(dirname(first.path)).toBe(beside)
    expect(dirname(second.path)).toBe(beside)
    expect(second.path).toBe(join(beside, "tally-second"))
  } finally {
    await w.end()
  }
})
