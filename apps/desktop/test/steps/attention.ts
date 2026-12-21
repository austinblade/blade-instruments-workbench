import { setTimeout as sleep } from "node:timers/promises"

import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for knowing when a Session needs me, at the `@desktop` Seam: what
 * Desktop notifies, and its Dock's badge, as the system would show them.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 10_000 })

/** Desktop open, its Workbench drawn, in front of the person or not. */
async function desktopOpen(inFront: boolean) {
  const w = world()
  await w.openDesktop()
  await w.workbench.shown()
  await w.putInFront(inFront)
}

/** A Session named `name` whose Agent asks `title`, and waits. */
const asking = (name: string, title: string) =>
  world().promptSession("~/dev/tally", name, [
    { ask: { title, kind: "yes_no" } },
    "Done.",
  ])

/** A Session named `name` whose Run finishes, as the Host lists it. */
async function finishing(name: string) {
  const w = world()
  const id = await w.promptSession("~/dev/tally", name, ["Done."])
  const client = await w.client()
  await poll(() => client.sessions.find((s) => s.id === id)?.unread).toBe(true)
}

export const attentionSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("Desktop is open, and not in front", () => desktopOpen(false))

  step("Desktop is open, and in front", () => desktopOpen(true))

  step("Desktop notified that {string} finished", async (name: string) => {
    await desktopOpen(false)
    await finishing(name)
    await poll(() => world().notified()).toContainEqual({
      title: name,
      body: "Finished",
    })
  })

  step("Desktop's badge reads {string}", async (count: string) => {
    await desktopOpen(false)
    await asking("migrate the fixtures", "Run rm -rf dist?")
    await poll(() => world().badge()).toBe(Number(count))
  })

  // ---- When ----------------------------------------------------------------

  step(
    "a Session {string} asks {string}",
    async (name: string, title: string) => {
      await asking(name, title)
    }
  )

  step("a Session {string} finishes its Run", finishing)

  step("I click the notification", () => world().clickNotification())

  step("{int} Sessions each ask a Question", async (count: number) => {
    for (let i = 1; i <= count; i++)
      await asking(`Session ${i}`, `Run step ${i}?`)
  })

  step("I answer that Session's Question", async () => {
    const w = world()
    const client = await w.client()
    const attachment = await client.attach(w.sessionId!)
    await poll(() => attachment.conversation.question).toBeDefined()
    const { id } = attachment.conversation.question!
    await client.answerQuestion(w.sessionId!, id, "Yes")
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "Desktop notifies {string} with {string}",
    async (title: string, body: string) => {
      await poll(() => world().notified()).toContainEqual({ title, body })
    }
  )

  step("Desktop notifies nothing", async () => {
    // Long enough for a notification the Host's list called for to show.
    await sleep(500)
    expect(await world().notified()).toEqual([])
  })

  step("Desktop is in front, showing {string}", async (name: string) => {
    const w = world()
    await poll(() => w.broughtForward()).toBe(true)
    await poll(() => w.workbench.openSessionName()).toBe(name)
  })

  step("the Dock's badge reads {string}", async (count: string) => {
    await poll(() => world().badge()).toBe(Number(count))
  })

  step("the Dock has no badge", async () => {
    await poll(() => world().badge()).toBe(0)
  })
}
