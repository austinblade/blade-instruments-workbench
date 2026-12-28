import { existsSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { HostClient } from "@workbench/host-client"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for keeping Sessions in the Rail, at the `@host` Seam: names, pins,
 * archives and deletions, as the Host keeps them and lists them to every
 * Client.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** The Clients a Scenario numbers: "the first Client", "the second". */
let numbered: HostClient[] = []

/** Open a Session in `path` from my window; the Scenario is about it. */
async function open(path: string) {
  const w = world()
  w.project(path)
  w.sessionId = await (await w.mine()).open(path)
  return w.sessionId
}

/** The Session's Agent works until it is stopped. */
async function working() {
  const w = world()
  w.runtime.willReply(["Done."], { pause: "before" })
  await (await w.mine()).prompt(w.session(), "Add a --json flag")
  await poll(async () => (await w.listed())?.status).toBe("working")
}

/** The Sessions the Host lists in the Project at `path`. */
async function listedIn(path: string) {
  const w = world()
  const sessions = await (await w.connect()).listSessions()
  return sessions.filter((s) => s.project === w.path(path))
}

export const listingSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("a pinned Session in {string}", async (path: string) => {
    const w = world()
    await (await w.mine()).pinSession(await open(path), true)
  })

  step(
    "a pinned Session in {string} whose Agent is working",
    async (path: string) => {
      const w = world()
      await (await w.mine()).pinSession(await open(path), true)
      await working()
    }
  )

  step(
    "a Session named by its first Prompt {string}",
    async (prompt: string) => {
      const w = world()
      await open("~/dev/tally")
      await (await w.mine()).prompt(w.session(), prompt)
      await poll(async () => (await w.listed())?.status).toBe("idle")
      expect((await w.listed())?.name).toBe(prompt)
    }
  )

  step("{int} Sessions in {string}", async (count: number, path: string) => {
    for (let i = 0; i < count; i++) await open(path)
    writeFileSync(join(world().project(path), "notes.md"), "# Notes\n")
  })

  step(
    "a Session in {string} and two Clients attached to the Host",
    async (path: string) => {
      const w = world()
      await open(path)
      numbered = [await w.connect(), await w.connect()]
      for (const client of numbered) await client.listSessions()
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I rename it {string}", async (name: string) => {
    const w = world()
    await (await w.mine()).renameSession(w.session(), name)
  })

  step("I archive it", async () => {
    const w = world()
    await (await w.mine()).archiveSession(w.session(), true)
  })

  step("I delete it", async () => {
    const w = world()
    await (await w.mine()).deleteSession(w.session())
  })

  step("I delete the Sessions in {string}", async (path: string) => {
    const w = world()
    await (await w.mine()).deleteProject(w.path(path))
  })

  step("the first Client renames it {string}", async (name: string) => {
    await numbered[0]!.renameSession(world().session(), name)
  })

  // ---- Then ----------------------------------------------------------------

  step("the Session is pinned", async () => {
    expect(await world().listed()).toMatchObject({ pinned: true })
  })

  step(
    ["the Session is named {string}", "the Session is still named {string}"],
    async (name: string) => {
      await poll(async () => (await world().listed())?.name).toBe(name)
    }
  )

  step("it is archived and not pinned", async () => {
    expect(await world().listed()).toMatchObject({
      archived: true,
      pinned: false,
    })
  })

  step("its Agent is stopped", async () => {
    const w = world()
    const kept = (await w.runtime.list()).map((session) => session.id)
    expect(kept).not.toContain(w.session())
  })

  step("the Host doesn't list it after it restarts", async () => {
    const w = world()
    await w.restart()
    expect(await w.listed()).toBeUndefined()
  })

  step("the Host lists no Sessions in {string}", async (path: string) => {
    expect(await listedIn(path)).toEqual([])
  })

  step("{string} and its files are still there", (path: string) => {
    expect(existsSync(join(world().path(path), "notes.md"))).toBe(true)
  })

  step("the second Client lists it as {string}", async (name: string) => {
    const w = world()
    await poll(
      () => numbered[1]!.sessions.find((s) => s.id === w.session())?.name
    ).toBe(name)
  })
}
