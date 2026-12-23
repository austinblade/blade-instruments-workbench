import { expect } from "vitest"

import type { Steps } from "../features"
import { briefFor, delegate, type Delegate } from "../fake-subagents"
import { SubagentsView } from "../subagents-view"
import { world, type World } from "../world"
import { openCanvasTab } from "./source-control"

/*
 * Steps for Delegate to Subagents, at the `@web` Seam: a Session whose
 * Agent delegated, as the Rail lists it and the Canvas's Subagents View
 * shows its Subagents, over a fake Host that delegates as the Agent would
 * (fake-subagents.ts).
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** The Session that delegated, as the Rail names it. */
const DELEGATING = "Add CSV import"
/** What a Subagent that is still working has written so far. */
const SOFAR = "Reading src/import.ts first."

/** Each Scenario's Subagents' Sessions, by their Agent. */
const subagents = new WeakMap<World, Map<string, string>>()
const subagentId = (agent: string) => {
  const id = subagents.get(world())?.get(agent)
  if (!id) throw new Error(`Nothing delegated to ${agent}`)
  return id
}

const view = new SubagentsView()

/** A Session whose Agent delegated to `delegates`, open in the Workbench. */
async function delegated(...delegates: Delegate[]) {
  const w = world()
  w.sessionId = w.host.namedSession("~/dev/tally", DELEGATING)
  await poll(() => w.host.summary(w.sessionId!)?.status).toBe("idle")
  const ids = delegate(w.host, w.sessionId, delegates)
  subagents.set(
    w,
    new Map(delegates.map(({ agent }, i) => [agent, ids[i]!] as const))
  )
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
}

const working = (...agents: string[]) =>
  delegated(...agents.map((agent) => ({ agent })))

export const subagentSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    [
      "a Session that delegated to {string} and {string}",
      "a Session whose Agent delegated to {string} and {string}",
    ],
    (a: string, b: string) => working(a, b)
  )

  step(
    "a Session whose Agent delegated to {string}, {string} and {string}",
    (a: string, b: string, c: string) => working(a, b, c)
  )

  step("a Session whose Agent delegated to {string}", (agent: string) =>
    delegated({ agent, sofar: SOFAR })
  )

  step(
    "a Session whose Agent delegated to {string}, which settled with {string}",
    async (agent: string, reply: string) => {
      await delegated({ agent, reply })
      const { host } = world()
      await poll(
        () => host.summary(subagentId(agent))?.subagent?.report
      ).not.toBeUndefined()
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I open its Subagents in the Canvas", async () => {
    await openCanvasTab("Subagents")
    await poll(() => view.shown).toBe(true)
  })

  step("I open {word} from the Canvas", async (agent: string) => {
    await openCanvasTab("Subagents")
    await poll(() => view.row(agent)).not.toBeUndefined()
    await view.open(agent)
  })

  step("I choose {string} in the Canvas", async (label: string) => {
    if (label !== "Stop all") throw new Error(`No step chooses ${label}`)
    await openCanvasTab("Subagents")
    await poll(() => view.shown).toBe(true)
    await view.stopAll()
  })

  // ---- Then ----------------------------------------------------------------

  step("its row in the Rail reads {string}", async (text: string) => {
    const { workbench } = world()
    await workbench.rail.unfold()
    await poll(() => workbench.rail.subagentsOf(DELEGATING)).toBe(text)
  })

  step("the Subagents' Sessions aren't listed beside it", async () => {
    const { workbench } = world()
    await workbench.rail.unfold()
    await poll(() => workbench.rail.everySession).toEqual([DELEGATING])
    for (const id of subagents.get(world())!.values())
      expect(workbench.rail.lists(id)).toBe(false)
  })

  step(
    "I see {word}'s Transcript, its Brief and its Report so far",
    async (agent: string) => {
      const { workbench } = world()
      const id = subagentId(agent)
      await poll(() => workbench.pathname).toBe(`/sessions/${id}`)
      await poll(() =>
        document.querySelector(`[data-document=session][data-session="${id}"]`)
      ).not.toBeNull()
      await poll(() => workbench.transcript.prompt).toBe(briefFor(agent))
      await poll(() => workbench.agentText).toContain(SOFAR)
      expect(
        document.querySelector(`[data-subagent-of="${world().sessionId}"]`)
      ).not.toBeNull()
    }
  )

  step("I can steer or stop it", async () => {
    const { host, workbench } = world()
    const id = workbench.pathname.split("/").at(-1)!
    expect(workbench.status).toBe("working")
    await workbench.write("Look at the tests too")
    await workbench.press("{Alt>}{Enter}{/Alt}")
    await poll(() => workbench.waiting).toContainEqual({
      waiting: "steer",
      text: "Look at the tests too",
    })
    await workbench.pressComposer("Stop")
    await poll(() => workbench.status).toBe("idle")
    expect(host.summary(id)?.subagent?.report?.partial).toBe("stopped")
  })

  step(
    "{word} and {word} are stopped",
    async (first: string, second: string) => {
      const { host } = world()
      for (const agent of [first, second]) {
        await poll(() => host.summary(subagentId(agent))?.status).toBe("idle")
        await poll(() => view.row(agent)?.status).toBe("idle")
      }
      await poll(
        () => view.shown && document.querySelector("[data-stop-all]")
      ).toBeNull()
    }
  )

  step("both Reports are marked partial", async () => {
    const { host } = world()
    for (const id of subagents.get(world())!.values())
      await poll(() => host.summary(id)?.subagent?.report?.partial).toBe(
        "stopped"
      )
    await poll(() => view.rows.map((row) => row.partial)).toEqual([
      "stopped",
      "stopped",
    ])
  })

  step("I see one row per Subagent, under its Delegation", async () => {
    const agents = [...subagents.get(world())!.keys()]
    await poll(() => view.delegations).toEqual([agents])
  })

  step(
    "each shows its Agent, its Status, its Model and how long it has run",
    async () => {
      await poll(() => view.rows.length).toBe(subagents.get(world())!.size)
      for (const row of view.rows) {
        expect(row.status).toBe("working")
        expect(row.model).toBe("claude-haiku-5-5")
        expect(row.ran).toMatch(/^\d+s$/)
      }
    }
  )

  step("{word}'s row shows {string}", async (agent: string, text: string) => {
    await poll(() => view.row(agent)?.report).toBe(text)
    expect(view.row(agent)?.partial).toBeNull()
  })
}
