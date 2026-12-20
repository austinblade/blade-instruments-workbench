import { foldEvents } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for keeping Sessions across Host restarts (adr/0010), at the
 * `@host` Seam. The World restarts its Host on the same State Dir, with a
 * new Fake Runtime that remembers nothing but resumes by id.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** The Session's conversation, as the Host has it now. */
const conversation = async () =>
  foldEvents((await world().eventLog()).map((logged) => logged.event))

export const keepingSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session in {string} where I asked {string} and the Agent replied {string}",
    async (path: string, prompt: string, reply: string) => {
      const w = world()
      w.project(path)
      const mine = await w.mine()
      w.sessionId = await mine.open(path)
      w.runtime.willReply([reply])
      await mine.prompt(w.session(), prompt)
      await poll(async () => (await conversation()).items).toHaveLength(2)
      await poll(async () => (await w.listed())?.status).toBe("idle")
    }
  )

  // ---- When ----------------------------------------------------------------

  step("the Host restarts", () => world().restart())

  step("the Host restarts on an Agent Runtime that can't resume it", () =>
    world().restart({ resumes: false })
  )

  step("I prompt the Session with {string}", async (text: string) => {
    const w = world()
    // Its Run works until I let it go on, as "the Run settles" does.
    w.runtime.willReply(["Done."], { pause: "before" })
    try {
      await (await w.mine()).prompt(w.session(), text)
    } catch (error) {
      w.refused = (error as Error).message
    }
  })

  // ---- Then ----------------------------------------------------------------

  step("the Host lists the Session named {string}", async (name: string) => {
    expect(await world().listed()).toMatchObject({ name })
  })

  step(
    "its conversation shows {string} and {string}",
    async (prompt: string, reply: string) => {
      expect((await conversation()).items).toMatchObject([
        { kind: "prompt", text: prompt },
        { kind: "message", text: reply },
      ])
    }
  )

  step("no Agent has been started", async () => {
    expect(await world().runtime.list()).toEqual([])
  })

  step("the Agent resumed the Session in {string}", (path: string) => {
    const w = world()
    expect(w.runtime.resumed).toEqual([
      { sessionId: w.session(), directory: w.path(path) },
    ])
  })

  step("I'm told the Session's Agent can't be resumed", () => {
    expect(world().refused).toContain("This Session's Agent can't be resumed")
  })

  step("its conversation ends Interrupted", async () => {
    expect((await conversation()).items.at(-1)).toEqual({
      kind: "interrupted",
    })
  })

  step(
    "{string} and {string} are waiting as queued",
    async (first: string, second: string) => {
      expect(
        (await conversation()).waiting.map((w) => [w.text, w.waiting])
      ).toEqual([
        [first, "queue"],
        [second, "queue"],
      ])
    }
  )

  step(
    "the Agent receives {string}, {string} and {string} in that order",
    async (first: string, second: string, third: string) => {
      const w = world()
      await poll(() =>
        w.runtime.received
          .filter((r) => r.sessionId === w.sessionId)
          .map((r) => r.text)
      ).toEqual([first, second, third])
    }
  )
}
