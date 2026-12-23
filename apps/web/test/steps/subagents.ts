import { expect } from "vitest"
import { userEvent } from "vitest/browser"

import type { Steps } from "../features"
import {
  briefFor,
  delegate,
  reportBack,
  type Delegate,
} from "../fake-subagents"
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
export const subagentId = (agent: string) => {
  const id = subagents.get(world())?.get(agent)
  if (!id) throw new Error(`Nothing delegated to ${agent}`)
  return id
}

const view = new SubagentsView()

/** A Session whose Agent delegated to `delegates`, open in the Workbench. */
export async function delegated(...delegates: Delegate[]) {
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

/** What "scout" and "worker" report: the worker's runs past two lines. */
const REPORTS: Record<string, string> = {
  scout: "The importer is in `src/import.ts`.",
  worker: [
    "Done: the export now writes its header row.",
    "I kept the column order the ledger uses, so old files still load,",
    "and added a test with an empty ledger, which writes the header alone.",
    "The importer reads the header now too, and skips it when it matches,",
    "so a file written before this change still imports without a fault.",
    "The last line is here.",
  ].join("\n\n"),
}

/** The Delegation card, or the Report card, in the open Transcript. */
const card = (kind: "delegation" | "reports") =>
  document.querySelector<HTMLElement>(`[data-item=${kind}]`)

/** The Delegation card's rows: each one's Agent, Brief and Status. */
const delegateRows = () =>
  [
    ...(card("delegation")?.querySelectorAll<HTMLElement>("[data-delegate]") ??
      []),
  ].map((row) => ({
    agent: row.dataset.delegate,
    status: row.dataset.status,
    brief: row.textContent?.includes(briefFor(row.dataset.delegate!)),
  }))

/** The Report of `agent` in the Report card. */
const reportOf = (agent: string) =>
  card("reports")?.querySelector<HTMLElement>(`[data-report="${agent}"]`)

/** Whether a Report's text is cut short, as it shows. */
const clamped = (agent: string) => {
  const text = reportOf(agent)?.querySelector<HTMLElement>("[data-report-text]")
  return !!text && text.scrollHeight > text.clientHeight + 1
}

/** The Session `ids`' Subagents settled, and their Reports came back. */
async function reported(ids: readonly string[]) {
  const { host } = world()
  for (const id of ids)
    await poll(() => host.summary(id)?.subagent?.report).not.toBeUndefined()
  reportBack(host, world().sessionId!, ids, REPORTS)
}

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

  step(
    'a Session whose Subagents "scout" and "worker" have reported',
    async () => {
      await delegated(
        { agent: "scout", reply: REPORTS.scout! },
        { agent: "worker", reply: REPORTS.worker! }
      )
      await reported([subagentId("scout"), subagentId("worker")])
    }
  )

  step(
    "a Session whose Subagent {string} was stopped before it reported",
    async (agent: string) => {
      await delegated({ agent, sofar: SOFAR })
      const id = subagentId(agent)
      await poll(() => world().host.summary(id)?.status).toBe("working")
      world().host.agent.stop(id)
      await reported([id])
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

  step("I'm reading another Session", async () => {
    const { host, workbench } = world()
    const other = host.namedSession("~/dev/tally", "Fix the export")
    await workbench.rail.unfold()
    await poll(() => workbench.rail.lists(other)).toBe(true)
    await workbench.rail.open(other)
    await poll(() => workbench.pathname).toBe(`/sessions/${other}`)
    await poll(() => view.shown).toBe(false)
  })

  step("I choose its Subagents in the Rail", async () => {
    await world().workbench.rail.openSubagents(DELEGATING)
  })

  step(
    "the Session that delegated is open, with its Subagents in the Canvas",
    async () => {
      await poll(() => world().workbench.pathname).toBe(
        `/sessions/${world().sessionId}`
      )
      await poll(() => view.shown).toBe(true)
      expect(view.delegations).toEqual([["scout", "researcher"]])
    }
  )

  step("I read its Transcript", async () => {
    await poll(() => card("delegation")).not.toBeNull()
  })

  step("I read the Report card", async () => {
    await poll(() => card("reports")).not.toBeNull()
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

  step("the Host lists {string} first", (agent: string) => {
    world().host.listFirst(subagentId(agent))
  })

  step(
    "I see one row per Subagent, under its Delegation, in the order it delegated them",
    async () => {
      const agents = [...subagents.get(world())!.keys()]
      await poll(() => view.delegations).toEqual([agents])
    }
  )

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

  step(
    "a Delegation card lists {string} and {string}, each with its Brief and Status",
    async (a: string, b: string) => {
      await poll(delegateRows).toEqual([
        { agent: a, status: "working", brief: true },
        { agent: b, status: "working", brief: true },
      ])
    }
  )

  step("choosing {string} opens its Session", async (agent: string) => {
    const row = card("delegation")!.querySelector<HTMLElement>(
      `[data-delegate="${agent}"] a`
    )!
    await userEvent.click(row)
    await poll(() => world().workbench.pathname).toBe(
      `/sessions/${subagentId(agent)}`
    )
  })

  step(
    "a Report card shows each Subagent's Brief and the start of its Report",
    async () => {
      await poll(() => card("reports")).not.toBeNull()
      for (const agent of ["scout", "worker"]) {
        const report = reportOf(agent)!
        expect(report.querySelector("[data-brief]")?.textContent).toBe(
          briefFor(agent)
        )
        expect(
          report.querySelector("[data-report-text]")?.textContent
        ).toContain(
          agent === "scout" ? "The importer is in src/import.ts." : "Done:"
        )
      }
      expect(clamped("scout")).toBe(false)
      expect(clamped("worker")).toBe(true)
      expect(world().workbench.transcript.prompt).not.toContain("reported")
    }
  )

  step(
    "choosing the Report of {string} shows all of it",
    async (agent: string) => {
      await userEvent.click(reportOf(agent)!.querySelector("button")!)
      await poll(() => clamped(agent)).toBe(false)
      expect(reportOf(agent)?.textContent).toContain("The last line is here.")
    }
  )

  step(
    "the Report of {string} is marked {string}",
    async (agent: string, text: string) => {
      await poll(
        () => reportOf(agent)?.querySelector("[data-partial-text]")?.textContent
      ).toBe(text)
    }
  )

  step("{string} shows the Prompt the Agent read", async (label: string) => {
    await userEvent.click(
      card("reports")!.querySelector<HTMLElement>(
        '[data-reports-card] [aria-label="More"]'
      )!
    )
    const choice = () =>
      [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
        (el) => el.textContent === label
      )
    await poll(choice).toBeTruthy()
    await userEvent.click(choice()!)
    await poll(
      () => card("reports")?.querySelector("[data-as-sent]")?.textContent
    ).toMatch(/^Your Subagents have reported\..*\n\n## scout/)
  })
}
