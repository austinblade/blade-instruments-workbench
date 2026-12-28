import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { runGit } from "../git.ts"
import { world } from "../world.ts"
import { subagentId } from "./subagents.ts"
import { currentWorktree } from "./worktrees.ts"

/*
 * Steps for Titles at the `@host` Seam. The Fake Runtime's Agent titles a
 * Session as a Scenario scripts it, and records each Session it was asked
 * to title. A Worktree's branch is read from the real git repository.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** Long enough for what follows a Run to have happened, if it would. */
const settleDown = () => new Promise((resolve) => setTimeout(resolve, 150))

/** How often `sessionId`'s Agent was asked for a Title, so far. */
const titles = (sessionId = world().session()) =>
  world().runtime.titles.guessed.filter((id) => id === sessionId).length

async function settled() {
  const w = world()
  await poll(async () => (await w.listed())?.status).toBe("idle")
  await settleDown()
}

const git = (folder: string, ...args: string[]) =>
  runGit(folder, args, world().home)

const branchOf = async (folder: string) =>
  (await git(folder, "branch", "--show-current")).trim()

export const namingSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("the Agent will title it {string}", (title: string) =>
    world().runtime.titles.will(title)
  )

  step("the Agent will title it {string} when I let it", (title: string) =>
    world().runtime.titles.will(title, { held: true })
  )

  step("the Agent can't title it", () =>
    world().runtime.titles.will(new Error("The model didn't answer"))
  )

  step("Name Sessions automatically is off", async () => {
    await (await world().mine()).setNaming(false)
  })

  step("its branch has been pushed", async () => {
    const folder = currentWorktree()
    const remote = `${world().root}/origin.git`
    await git(folder, "init", "--quiet", "--bare", remote)
    await git(folder, "remote", "add", "origin", remote)
    await git(folder, "push", "--quiet", "origin", "HEAD")
  })

  step(
    "{string} has a branch {string}",
    async (path: string, branch: string) => {
      await git(world().path(path), "branch", branch)
    }
  )

  step("another Session working in that Worktree", async () => {
    const w = world()
    const client = await w.mine()
    const other = await client.open(currentWorktree())
    w.otherSessionId = other
    w.runtime.willReply(["Done."], { pause: "before" })
    await client.prompt(other, "Look around")
    await poll(() => w.runtime.waiting).toBe(true)
  })

  // ---- When ----------------------------------------------------------------

  step("I let the Agent title it", async () => {
    world().runtime.titles.let()
    await settleDown()
  })

  step("the other Session's Run settles", () => {
    world().runtime.letReply(undefined, world().otherSessionId)
  })

  // ---- Then ----------------------------------------------------------------

  step("the Agent was asked for {int} Title", async (count: number) => {
    await poll(() => titles()).toBe(count)
    await settled()
    expect(titles()).toBe(count)
  })

  step("the Agent wasn't asked for a Title", async () => {
    await settled()
    expect(titles()).toBe(0)
  })

  step("{string} wasn't asked for a Title", async (agent: string) => {
    const id = await subagentId(agent)
    await settleDown()
    expect(titles(id)).toBe(0)
  })

  step("that Worktree's folder is on branch {string}", async (name: string) => {
    await poll(() => branchOf(currentWorktree())).toBe(name)
  })

  step(
    "that Worktree's folder stays on branch {string}",
    async (name: string) => {
      await settleDown()
      expect(await branchOf(currentWorktree())).toBe(name)
    }
  )

  step("the Host has Name Sessions automatically off", async () => {
    expect(await (await world().mine()).naming()).toBe(false)
  })
}
