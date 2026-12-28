import { writeFileSync } from "node:fs"
import { join } from "node:path"

import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { runGit } from "../git.ts"
import { world } from "../world.ts"

/*
 * Steps for a Worktree's Sessions in the Rail, at the `@host` Seam: a real
 * git repository in the temporary home, a Worktree made by the Host, and
 * how the Host lists and keeps the Sessions in it.
 */

/** The Worktree a Scenario made last, as the Host made it. */
let worktree: string | undefined

/** "That Worktree": its folder. */
export function currentWorktree() {
  if (!worktree) throw new Error("No Worktree yet: make one first")
  return worktree
}

/** A git repository at `path`, with one commit. */
export async function repository(path: string) {
  const w = world()
  const folder = w.project(path)
  const git = (...args: string[]) => runGit(folder, args, w.home)
  await git("init", "--quiet", "-b", "main")
  // The Host commits a Subagent's Worktree as whoever the repository says;
  // a CI runner has no identity of its own to fall back on.
  await git("config", "user.name", "Test")
  await git("config", "user.email", "test@example.com")
  writeFileSync(join(folder, "README.md"), "# Tally\n")
  await git("add", "README.md")
  await git("commit", "--quiet", "-m", "initial")
  return folder
}

/** A Worktree of the repository at `path` on `branch`, as the Host makes one. */
async function worktreeOf(path: string, branch: string) {
  const client = await world().mine()
  worktree = (await client.createWorktree(await repository(path), branch)).path
  return worktree
}

async function openIn(folder: string) {
  const w = world()
  w.sessionId = await (await w.mine()).open(folder)
  return w.sessionId
}

const listed = async () => (await world().connect()).listSessions()

export const worktreeSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Worktree of {string} on branch {string}",
    async (path: string, branch: string) => {
      await worktreeOf(path, branch)
    }
  )

  step("a Session in that Worktree", async () => {
    await openIn(currentWorktree())
  })

  step(
    "a Session in {string} and one in a Worktree of it",
    async (path: string) => {
      const folder = await worktreeOf(path, "wb/quiet-stone")
      await openIn(world().path(path))
      await openIn(folder)
    }
  )

  // ---- When ----------------------------------------------------------------

  step("a Client lists Sessions", () => {})

  step("I archive the Sessions in {string}", async (path: string) => {
    const w = world()
    await (await w.mine()).archiveProject(w.path(path))
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the Session's Project is {string} on branch {string}",
    async (path: string, branch: string) => {
      await expect
        .poll(
          async () => (await listed()).find((s) => s.id === world().sessionId),
          { timeout: 3000 }
        )
        .toMatchObject({
          project: worktree,
          worktree: { repository: world().path(path), branch },
        })
    }
  )

  step(
    "the Host lists no Sessions in {string} or its Worktrees",
    async (path: string) => {
      const repo = world().path(path)
      const left = (await listed()).filter(
        (s) => !s.archived && (s.project === repo || s.project === worktree)
      )
      expect(left).toEqual([])
      expect((await listed()).length).toBe(2)
    }
  )
}
