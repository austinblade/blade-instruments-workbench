import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for a Worktree's Sessions in the Rail, at the `@web` Seam: the
 * Host lists each with its repository and branch, and the Rail groups it
 * inside the repository's Project, under its branch.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** The Workbench, open on the home Document, the Host's Sessions in. */
async function workbench() {
  const w = world()
  if (!w.workbench.started) await w.workbench.start(w.client, "/")
  await poll(() => w.client.sessions.length).toBeGreaterThan(0)
  return w.workbench
}

export const worktreeSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session {string} in a Worktree of {string} on {string}",
    (name: string, path: string, branch: string) => {
      const { host } = world()
      const repository = host.folders.resolve(path)
      const slug = branch.replace(/[^a-zA-Z0-9._-]+/g, "-")
      const parent = repository.replace(/\/[^/]+$/, "")
      const folder = `${parent}/.worktrees/${repository.split("/").at(-1)}-${slug}`
      const id = host.namedSession(folder, name)
      host.summary(id)!.worktree = { repository, branch }
      world().sessionId = id
    }
  )

  // ---- Then ----------------------------------------------------------------

  step("the Rail lists one Project, {string}", async (name: string) => {
    const bench = await workbench()
    await poll(() => bench.rail.projects).toEqual([name])
  })

  step(
    "{string} lists {string}, then {string} holding {string}",
    async (project: string, first: string, branch: string, held: string) => {
      const bench = await workbench()
      await bench.rail.unfold()
      await poll(() => bench.rail.outline(project)).toEqual([
        first,
        { branch, sessions: [held] },
      ])
    }
  )
}
