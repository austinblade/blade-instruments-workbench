import { HostClient, inMemoryTransport } from "@workbench/host-client"
import { expect } from "vitest"

import type { Steps } from "../features"
import { WorkbenchDriver } from "../workbench-driver"
import { world } from "../world"

/*
 * Steps for knowing when a Session needs me, at the `@web` Seam: what the
 * Rail shows unread, and what reads it, in one window or two.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** The Workbench in the window I use, open on the home Document. */
async function mine() {
  const w = world()
  if (!w.workbench.started) await w.workbench.start(w.client, "/")
  await poll(() => w.workbench.rail.projects.length).toBeGreaterThan(0)
  return w.workbench
}

/** A Session of the Scenario's, as the Host lists it. */
const summary = (sessionId: string) =>
  world().client.sessions.find((s) => s.id === sessionId)

/** I opened a Session in `path` other than the one the Scenario is about. */
async function openAnother(path: string) {
  const w = world()
  const about = w.sessionId
  const another = w.host.namedSession(path, "tidy the changelog")
  await poll(() => summary(another)?.status).toBe("idle")
  const bench = await mine()
  await bench.rail.open(another)
  await poll(() => bench.sessionOpen).toBe(true)
  w.sessionId = about
}

export const attentionSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session {string} in {string} whose Agent is working",
    (name: string, path: string) => {
      const w = world()
      w.sessionId = w.host.workingSession(path, name)
    }
  )

  step("I have another Session open", () => openAnother("~/dev/scratch"))

  step("I have it open", async () => {
    const w = world()
    const bench = await mine()
    await bench.rail.open(w.sessionId!)
    await poll(() => bench.status).toBe("working")
  })

  step(
    "an unread Session {string} in {string}",
    async (name: string, path: string) => {
      const w = world()
      w.sessionId = w.host.namedSession(path, name)
      await poll(() => w.host.unread(w.sessionId!)).toBe(true)
    }
  )

  step("I have a Session in another Project open", async () => {
    const w = world()
    const about = w.sessionId
    const another = w.host.namedSession("~/dev/scratch", "tidy the changelog")
    await poll(() => w.host.unread(another)).toBe(true)
    await w.workbench.start(w.client, `/sessions/${another}`)
    await poll(() => w.workbench.sessionOpen).toBe(true)
    w.sessionId = about
  })

  step("the Workbench open in two windows", async () => {
    const w = world()
    await mine()
    const client = new HostClient(inMemoryTransport(w.host))
    const workbench = new WorkbenchDriver()
    await workbench.start(client, "/")
    w.other = { client, workbench }
    await poll(() => workbench.rail.projects.length).toBeGreaterThan(0)
    // Both windows show it unread, before either reads it.
    for (const bench of [w.workbench, workbench]) {
      await bench.rail.unfold()
      await poll(() => bench.rail.unread(w.host.nameOf(w.sessionId!))).toBe(
        true
      )
    }
  })

  // ---- When ----------------------------------------------------------------

  step("its Run finishes", () => world().host.letReply())

  step("I open it from the Rail", async () => {
    const w = world()
    const bench = await mine()
    await bench.rail.open(w.sessionId!)
    await poll(() => bench.sessionOpen).toBe(true)
  })

  step("I open it from the Rail in one", async () => {
    const w = world()
    await w.workbench.rail.open(w.sessionId!)
    await poll(() => w.workbench.sessionOpen).toBe(true)
  })

  // ---- Then ----------------------------------------------------------------

  step("the Rail shows {string} as unread", async (name: string) => {
    const bench = await mine()
    await bench.rail.unfold()
    await poll(() => bench.rail.unread(name)).toBe(true)
  })

  step("the Rail shows {string} as read", async (name: string) => {
    const w = world()
    const bench = await mine()
    await bench.rail.unfold()
    // Settled first, so "read" isn't only "not finished yet".
    await poll(() => summary(w.sessionId!)?.status).toBe("idle")
    await poll(() => bench.rail.unread(name)).toBe(false)
    expect(w.host.unread(w.sessionId!)).toBe(false)
  })

  step("the other's Rail shows {string} as read", async (name: string) => {
    const bench = world().other!.workbench
    await bench.rail.unfold()
    await poll(() => bench.rail.unread(name)).toBe(false)
  })

  step(
    "the Rail shows {string} folded, holding something unread",
    async (project: string) => {
      const bench = await mine()
      await poll(() => bench.rail.project(project).folded).toBe(true)
      await poll(() => bench.rail.holdsUnread(project)).toBe(true)
    }
  )
}
