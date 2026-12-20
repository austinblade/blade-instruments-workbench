import { expect } from "vitest"
import { userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for keeping Sessions in the Rail, at the `@web` Seam: the Rail as a
 * person reads and uses it (rail-view.ts), over a Host that keeps names,
 * pins and archives as the real one does.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** The Session a Scenario last named, for "And under …". */
let named: string | undefined

/** The Workbench, open on the home Document, the Host's Sessions in. */
async function workbench() {
  const w = world()
  if (!w.workbench.started) await w.workbench.start(w.client, "/")
  await poll(() => w.client.sessions.length).toBeGreaterThan(0)
  return w.workbench
}

/**
 * Whatever the Workbench sent has reached the Host: it answers commands in
 * the order they come, so one more answer means it has the rest.
 */
const settled = () => world().client.listSessions()

/** A Session named `name` in `path`, as its first Prompt named it. */
const session = (name: string, path: string) => {
  const w = world()
  w.sessionId = w.host.namedSession(path, name)
}

export const listingSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "Sessions {string} then {string} in {string}",
    (first: string, second: string, path: string) => {
      session(first, path)
      session(second, path)
    }
  )

  step("{int} Sessions in {string}", (count: number, path: string) => {
    for (let i = 1; i <= count; i++) session(`Session ${i}`, path)
  })

  step("a Session {string} in {string}", session)

  step(
    "an archived Session {string} in {string}",
    (name: string, path: string) => {
      session(name, path)
      world().host.archive(world().sessionId!)
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I pin it from the Rail", async () => {
    const bench = await workbench()
    named = world().host.nameOf(world().sessionId!)
    await bench.rail.pin(named)
  })

  step(
    "I start renaming it in the Rail, type {string} and press Escape",
    async (text: string) => {
      const bench = await workbench()
      await bench.rail.rename(
        world().host.nameOf(world().sessionId!),
        text,
        "{Escape}"
      )
      await poll(() =>
        document.querySelector("[data-rail] input[aria-label='Session name']")
      ).toBeNull()
      await settled()
    }
  )

  step("I stop it from the Rail", async () => {
    const bench = await workbench()
    await bench.rail.choose(world().host.nameOf(world().sessionId!), "Stop")
  })

  step("I open its menu in the Rail", async () => {
    const bench = await workbench()
    await bench.rail.menu(world().host.nameOf(world().sessionId!))
  })

  step("I filter the Rail for {string}", async (text: string) => {
    const bench = await workbench()
    await bench.rail.filter(text)
  })

  step("I open {string}", async (label: string) => {
    await world().workbench.rail.openShelf(label)
  })

  step("I restore {string}", async (name: string) => {
    await world().workbench.rail.restore(name)
  })

  step("I delete it from the Rail and cancel", async () => {
    const bench = await workbench()
    await bench.rail.choose(world().host.nameOf(world().sessionId!), "Delete…")
    await poll(
      () => document.querySelector("[role=dialog]")?.textContent
    ).toContain("Delete this Session?")
    const cancel = [
      ...document.querySelectorAll<HTMLElement>("[role=dialog] button"),
    ].find((button) => button.textContent?.trim() === "Cancel")
    await userEvent.click(cancel!)
    await poll(() => document.querySelector("[role=dialog]")).toBeNull()
    await settled()
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the Rail lists {string} then {string} under {string}",
    async (first: string, second: string, project: string) => {
      const bench = await workbench()
      await bench.rail.unfold()
      await poll(() => bench.rail.sessionsUnder(project)).toEqual([
        first,
        second,
      ])
    }
  )

  step(
    "the Rail shows {string} folded, holding {int} Sessions",
    async (name: string, count: number) => {
      const bench = await workbench()
      await poll(() => bench.rail.project(name)).toEqual({
        folded: true,
        count: String(count),
      })
    }
  )

  step("the Rail shows that Session as blocked", async () => {
    const bench = await workbench()
    await bench.rail.unfold()
    await poll(() => bench.rail.statusOf(world().sessionId!)).toBe("blocked")
  })

  step("the Rail lists {string} under Pinned", async (name: string) => {
    named = name
    await poll(() => world().workbench.rail.pinned).toEqual([name])
  })

  step("under {string}", async (project: string) => {
    const bench = world().workbench
    await bench.rail.unfold()
    await poll(() => bench.rail.sessionsUnder(project)).toContain(named)
  })

  step(
    "the Rail lists {string} under {string}",
    async (name: string, project: string) => {
      named = name
      const bench = await workbench()
      await bench.rail.unfold()
      await poll(() => bench.rail.sessionsUnder(project)).toContain(name)
    }
  )

  step("{string} under {string}", async (name: string, project: string) => {
    await poll(() => world().workbench.rail.sessionsUnder(project)).toContain(
      name
    )
  })

  step("not {string}", (name: string) => {
    expect(world().workbench.rail.everySession).not.toContain(name)
  })

  step("the Session is idle", async () => {
    const w = world()
    await poll(() => w.workbench.rail.statusOf(w.sessionId!)).toBe("idle")
  })

  step("the menu offers no Stop", () => {
    const items = [...document.querySelectorAll("[role=menuitem]")].map(
      (item) => item.textContent?.trim()
    )
    expect(items).toContain("Rename")
    expect(items).not.toContain("Stop")
  })
}
