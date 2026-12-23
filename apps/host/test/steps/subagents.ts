import { existsSync } from "node:fs"
import { join } from "node:path"

import type { RuntimeToolResult } from "@workbench/agent-runtime"
import { foldEvents, type Event } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"
import { described, hostFolder, writeAgent } from "./agents.ts"

/*
 * Steps for Delegation at the `@host` Seam. The Session's Agent delegates
 * as an Agent Runtime would, by calling its Delegation tool; each Subagent
 * is a Session the Host lists, found by its Agent's name. A Subagent works
 * until a step lets it settle: it has written "<agent> is looking." by
 * then, and its Report is the Message it settles with.
 */

const DELEGATE = "delegate"
const PARTIAL: Record<string, string> = {
  stopped: "stopped",
  "out of time": "out_of_time",
  interrupted: "interrupted",
}

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

let answered: RuntimeToolResult | undefined
const briefs = new Map<string, string>()

/** A Named Agent to delegate to, unless the Host has it already. */
export function delegateTo(name: string, fields = ["tools: read, search"]) {
  if (existsSync(join(hostFolder(), name))) return
  writeAgent(hostFolder(), name, [
    described(name),
    "offered: delegate",
    ...fields,
  ])
}

/** The Session that delegates, in ~/tally. */
async function openSession() {
  const w = world()
  w.project("~/tally")
  w.sessionId = await (await w.mine()).open("~/tally")
}

/** Its Agent delegates to each Agent with its Brief, as a Tool Call. */
export async function delegate(...subagents: [agent: string, brief: string][]) {
  const w = world()
  for (const [agent, brief] of subagents) briefs.set(agent, brief)
  answered = await w.runtime.invokeTool(w.session(), DELEGATE, {
    subagents: subagents.map(([agent, brief]) => ({ agent, brief })),
  })
  return answered
}

/** A Session whose Agent delegated to `names`, each still working. */
async function delegated(...names: string[]) {
  const w = world()
  for (const name of names) {
    delegateTo(name)
    w.runtime.willReplyAs(name, [`${name} is looking.`, "…"], {
      pause: "between",
    })
  }
  await openSession()
  const result = await delegate(
    ...names.map((name) => [name, `${name}, look around`] as [string, string])
  )
  expect(result.isError).toBeFalsy()
  // Each has written its first line, and waits to be let go on.
  for (const name of names)
    await poll(async () => {
      const found = await subagent(name)
      if (!found) return ""
      const events = (await w.eventLog(found.id)).map(({ event }) => event)
      return events
        .map((e) => (e.type === "message_text" ? e.text : ""))
        .join("")
    }).toBe(`${name} is looking.`)
}

/** The Subagents of the Session the Scenario is about, as listed. */
async function subagents() {
  const w = world()
  const listed = await (await w.connect()).listSessions()
  return listed.filter((s) => s.subagent?.delegatedBy === w.sessionId)
}

export const subagent = async (agent: string) =>
  (await subagents()).find((s) => s.agent === agent)

export async function subagentId(agent: string) {
  const found = await subagent(agent)
  if (!found) throw new Error(`No Subagent ${agent}`)
  return found.id
}

/** The Events recorded in `id` since its Agent delegated. */
async function sinceDelegated(id = world().session()) {
  const log = (await world().eventLog(id)).map(({ event }) => event)
  return log.slice(log.findIndex((e) => e.type === "delegated") + 1)
}

const prompts = (events: Event[]) =>
  events.flatMap((e) => (e.type === "prompted" ? [e.text] : []))

/** What the Session's Agent can delegate to, as it was told. */
function delegation() {
  const w = world()
  return w.runtime.offeredTools
    .get(w.session())
    ?.find((t) => t.name === DELEGATE)
}

async function settles(agent: string, report = `${agent} found it.`) {
  const w = world()
  const id = await subagentId(agent)
  w.runtime.letReply([report], id)
  await poll(async () => (await subagent(agent))?.subagent?.report).toBeTruthy()
}

export const subagentSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "the Host has the Agent {string}, offered to delegate to",
    (name: string) => delegateTo(name)
  )

  step("the Host has the Agent {string}, offered to start", (name: string) =>
    writeAgent(hostFolder(), name, [described(name), "offered: start"])
  )

  step(
    "the Host has the Agent {string} with a time limit of {int} minutes",
    (name: string, minutes: number) =>
      delegateTo(name, ["tools: read, search", `time-limit: ${minutes}m`])
  )

  step(
    [
      "a Session whose Agent delegated to {string}",
      "a Session that delegated to {string}",
    ],
    (name: string) => delegated(name)
  )

  step(
    [
      "a Session whose Agent delegated to {string} and {string}",
      "a Session that delegated to {string} and {string}",
    ],
    (first: string, second: string) => delegated(first, second)
  )

  step("the Session's Agent is working on {string}", async (text: string) => {
    const w = world()
    w.runtime.willReply(["Written."], { pause: "before" })
    await (await w.mine()).prompt(w.session(), text)
    await poll(async () => (await w.listed())?.status).toBe("working")
  })

  // ---- When ----------------------------------------------------------------

  step("its Agent delegates to {string}", (agent: string) =>
    delegate([agent, `${agent}, look around`])
  )

  step(
    "its Agent delegates to {string} with {string} and to {string} with {string}",
    (a: string, briefA: string, b: string, briefB: string) => {
      delegateTo(a)
      delegateTo(b)
      return delegate([a, briefA], [b, briefB])
    }
  )

  step("{string} settles with {string}", settles)
  step("{string} settles", (agent: string) => settles(agent))

  step("I stop {string}", async (agent: string) => {
    await (await world().mine()).stopRun(await subagentId(agent))
  })

  step(
    "{string} is still working {int} minutes later",
    async (agent: string, minutes: number) => {
      expect((await subagent(agent))?.status).toBe("working")
      world().clock.pass(minutes * 60_000)
    }
  )

  step("the Host restarts while {string} is working", async (agent: string) => {
    expect((await subagent(agent))?.status).toBe("working")
    await world().restart()
  })

  step("{string} asks {string}", async (agent: string, title: string) => {
    const w = world()
    w.runtime.letReply(
      [{ ask: { title, kind: "yes_no" } }, "Kept."],
      await subagentId(agent)
    )
  })

  // ---- Then ----------------------------------------------------------------

  step("its Agent can delegate to {string}", (agent: string) => {
    expect(delegation()?.description).toContain(agent)
  })

  step("it can't delegate to {string}", (agent: string) => {
    expect(delegation()?.description).not.toContain(agent)
  })

  step(
    "the Delegation is refused, naming the Agents it can delegate to",
    () => {
      expect(answered?.isError).toBe(true)
      expect(answered?.text).toContain("scout")
    }
  )

  step("no Subagent starts", async () => {
    expect(await subagents()).toEqual([])
  })

  step(
    "two Sessions start in {string}, as {string} and {string}",
    async (path: string, a: string, b: string) => {
      const started = await subagents()
      expect(started.map((s) => [s.agent, s.project]).sort()).toEqual(
        [a, b].map((agent) => [agent, world().path(path)]).sort()
      )
    }
  )

  step("each one's first Prompt is its Brief", async () => {
    for (const s of await subagents()) {
      const events = (await world().eventLog(s.id)).map(({ event }) => event)
      expect(prompts(events)[0]).toBe(briefs.get(s.agent!))
    }
  })

  step(
    "each is linked to the Session that delegated, and to its place in the Delegation",
    async () => {
      const listed = await subagents()
      for (const s of listed)
        expect(s.subagent?.delegatedBy).toBe(world().session())
      const order = (agent: string) =>
        listed.find((s) => s.agent === agent)?.subagent?.order
      expect([order("scout"), order("researcher")]).toEqual([0, 1])
    }
  )

  step(
    "the Agent's Tool Call ends at once, saying the Subagent started",
    () => {
      expect(answered?.isError).toBeFalsy()
      expect(answered?.text).toMatch(/started/i)
      expect(answered?.text).toContain("scout")
    }
  )

  step("the Agent goes on with its Run", async () => {
    expect((await world().listed())?.status).toBe("working")
  })

  step("the Session has no Prompt from the Delegation yet", async () => {
    const events = await sinceDelegated()
    expect(prompts(events)).toEqual([])
    expect(events.some((e) => e.type === "prompt_waiting")).toBe(false)
  })

  step(
    "the Session is prompted once, with both Reports, each under its Subagent's name",
    async () => {
      await poll(async () => prompts(await sinceDelegated()).length).toBe(1)
      const [text] = prompts(await sinceDelegated())
      expect(text).toMatch(/scout[^\n]*\n+the importer is in src\/import\.ts/)
      expect(text).toMatch(/researcher[^\n]*\n+it strips a BOM by default/)
    }
  )

  step("the Reports are a queued Prompt", async () => {
    await poll(async () => {
      const events = await sinceDelegated()
      return foldEvents(events).waiting.map((w) => w.waiting)
    }).toEqual(["queue"])
  })

  step("they're delivered when the Run settles", async () => {
    const w = world()
    w.runtime.letReply(undefined, w.session())
    await poll(async () => prompts(await sinceDelegated()).at(-1)).toContain(
      "scout found it."
    )
  })

  for (const [said, partial] of Object.entries(PARTIAL))
    step(
      `{string}'s Report is marked partial, as ${said}`,
      async (agent: string) => {
        await poll(
          async () => (await subagent(agent))?.subagent?.report?.partial
        ).toBe(partial)
        const reported = (await sinceDelegated()).find(
          (e) => e.type === "reported"
        )
        expect(reported).toMatchObject({
          reports: expect.arrayContaining([
            expect.objectContaining({ agent, partial }),
          ]),
        })
      }
    )

  step("it carries what {string} had written so far", async (agent: string) => {
    const report = (await subagent(agent))?.subagent?.report
    expect(report?.excerpt).toBe(`${agent} is looking.`)
  })

  step("the Host stops {string}", async (agent: string) => {
    await poll(async () => (await subagent(agent))?.status).toBe("idle")
  })

  step(
    "the Reports wait as a queued Prompt in the Session that delegated",
    async () => {
      const waiting = foldEvents(await sinceDelegated()).waiting
      expect(waiting.map((w) => [w.waiting, w.text])).toEqual([
        ["queue", expect.stringContaining("scout")],
      ])
    }
  )

  step(
    "the Question waits for me, in {string}'s Session",
    async (agent: string) => {
      await poll(async () => (await subagent(agent))?.question).toBe(
        "Keep the old flag?"
      )
    }
  )

  step("the Session that delegated needs me", async () => {
    await poll(async () => (await world().listed())?.subagentQuestion).toBe(
      "Keep the old flag?"
    )
  })

  step("the Session's Agent settles", () => {
    const w = world()
    w.runtime.letReply(undefined, w.session())
  })

  step(
    "the Prompt that starts its next Run is the Delegation's Reports",
    async () => {
      await poll(async () => {
        const events = await sinceDelegated()
        return events.findLast((e) => e.type === "prompted")
      }).toMatchObject({ reports: "1", text: expect.stringContaining("scout") })
    }
  )

  step("each Report keeps its Subagent's Brief and what it said", async () => {
    const log = (await world().eventLog(world().session())).map((e) => e.event)
    const card = foldEvents(log).items.findLast((i) => i.kind === "reports")
    expect(card).toMatchObject({
      delegationId: "1",
      reports: [
        {
          agent: "scout",
          brief: briefs.get("scout"),
          text: "the importer is in src/import.ts",
        },
        {
          agent: "worker",
          brief: briefs.get("worker"),
          text: "the export writes its header",
        },
      ],
    })
  })

  step("{string} can't delegate", async (agent: string) => {
    const id = await subagentId(agent)
    const tools = world().runtime.offeredTools.get(id) ?? []
    expect(tools.map((t) => t.name)).not.toContain(DELEGATE)
  })
}
