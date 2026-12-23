import { existsSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"
import { delegate, delegateTo, subagent, subagentId } from "./subagents.ts"
import { repository } from "./worktrees.ts"

/*
 * Steps for where a Subagent works, at the `@host` Seam: a real git
 * repository in the temporary home, and the folder each Subagent's Session
 * is in. The Fake Runtime's Agent writes no files, so a step writes the
 * change a Subagent makes into its folder, as its tools would.
 */

const MERGE = "merge_subagent"
const CHANGE = "importer.ts"

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 5000 })

/** Where a Subagent works, once its Session is placed. */
async function folderOf(agent: string) {
  await poll(async () => (await subagent(agent))?.project).toBeTruthy()
  return (await subagent(agent))!.project
}

/** A Session in a git repository at `path`. */
async function inRepository(path: string) {
  const w = world()
  const folder = await repository(path)
  w.sessionId = await (await w.mine()).open(folder)
  return folder
}

/** `agent` writes `CHANGE` into the folder it works in. */
async function changes(agent: string) {
  writeFileSync(join(await folderOf(agent), CHANGE), "export {}\n")
}

export const subagentWorktreeSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "the Host has the Agent {string}, whose tools change files",
    (name: string) => delegateTo(name, [])
  )

  step("a Session in the repository {string}", inRepository)

  step(
    "a Session whose Agent delegated to {string}, which settled with changes",
    async (agent: string) => {
      const w = world()
      delegateTo(agent, [])
      w.runtime.willReplyAs(agent, ["Changed the importer."])
      await inRepository("~/tally")
      await delegate([agent, "change the importer"])
      await poll(
        async () => (await subagent(agent))?.subagent?.report
      ).toBeTruthy()
      await changes(agent)
    }
  )

  // ---- When ----------------------------------------------------------------

  step("the Agent asks to merge {string}'s changes", async (agent: string) => {
    const w = world()
    const merged = await w.runtime.invokeTool(w.session(), MERGE, {
      subagent: await subagentId(agent),
    })
    expect(merged.isError, merged.text).toBeFalsy()
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "{string}'s Session runs on a new Worktree of {string}",
    async (agent: string, path: string) => {
      const folder = await folderOf(agent)
      await poll(
        async () => (await subagent(agent))?.worktree?.repository
      ).toBe(world().path(path))
      expect(folder).not.toBe(world().path(path))
    }
  )

  step(
    "a change {string} makes isn't in the Session that delegated's folder",
    async (agent: string) => {
      await changes(agent)
      expect(existsSync(join((await world().listed())!.project, CHANGE))).toBe(
        false
      )
    }
  )

  step(
    "{string}'s changes are in the Session that delegated's folder",
    async () => {
      const parent = (await world().listed())!.project
      expect(existsSync(join(parent, CHANGE))).toBe(true)
    }
  )

  step("{string}'s Worktree is removed", async (agent: string) => {
    expect(existsSync(await folderOf(agent))).toBe(false)
  })

  step(
    "{string}'s Session runs in {string} itself",
    async (agent: string, path: string) => {
      expect(await folderOf(agent)).toBe(world().path(path))
      expect((await subagent(agent))?.worktree).toBeUndefined()
    }
  )
}
