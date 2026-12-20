import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for features/sessions/, at the `@host` Seam: the composed Host as
 * its Clients meet it. The Agent is the Fake Runtime's, scripted in the
 * workbench's words.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** Open a Session in `path`, from my window. */
async function openSession(path: string) {
  const w = world()
  w.sessionId = await (await w.mine()).open(path)
}

const textOf = (events: { event: { type: string; text?: string } }[]) =>
  events
    .map(({ event }) => (event.type === "message_text" ? event.text : ""))
    .join("")

export const sessionSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("a Project {string}", (path: string) => {
    world().project(path)
  })

  step("a Session in {string}", async (path: string) => {
    world().project(path)
    await openSession(path)
  })

  step("the Agent will reply {string} when I let it", (text: string) => {
    world().runtime.willReply([text], { pause: "before" })
  })

  step("a Client attached to it that has seen its Events so far", async () => {
    const w = world()
    const client = await w.connect()
    const attachment = await client.attach(w.session())
    w.client = { attachment, heard: [] }
    attachment.onEvent((event) => w.client!.heard.push(event))
  })

  // ---- When ----------------------------------------------------------------

  step("I open a Session in {string}", openSession)

  step("I prompt {string}", async (text: string) => {
    const w = world()
    const mine = await w.mine()
    // I prompt from the Session's conversation, so my window follows it.
    await mine.attach(w.session())
    await mine.prompt(w.session(), text)
  })

  step("I let the Agent reply", async () => {
    const w = world()
    await poll(() => w.runtime.waiting).toBe(true)
    w.runtime.letReply()
  })

  step("every Client detaches", async () => {
    await world().disconnectAll()
  })

  step("the Client detaches", async () => {
    await world().client!.attachment.detach()
  })

  step(
    "the Agent replies {string} to {string}",
    async (reply: string, prompt: string) => {
      const w = world()
      w.runtime.willReply([reply])
      // From another window: the Client the Scenario names is away.
      await (await w.connect()).prompt(w.session(), prompt)
      await poll(async () => (await w.listed())?.status).toBe("idle")
    }
  )

  step("the Client reattaches from the last Sequence it saw", async () => {
    const { client } = world()
    client!.heard.length = 0
    client!.seen = client!.attachment.position
    await client!.attachment.reattach()
  })

  // ---- Then ----------------------------------------------------------------

  step("the Host lists a Session under {string}", async (path: string) => {
    const w = world()
    const sessions = await (await w.connect()).listSessions()
    expect(sessions.map((s) => s.project)).toContain(w.path(path))
  })

  step("its Agent is working in {string}", async (path: string) => {
    const w = world()
    const kept = await w.runtime.list()
    expect(kept.find((s) => s.id === w.sessionId)?.directory).toBe(w.path(path))
  })

  step("the Session is working", async () => {
    await poll(async () => (await world().listed())?.status).toBe("working")
  })

  step("the Session is idle", async () => {
    await poll(async () => (await world().listed())?.status).toBe("idle")
  })

  step(
    "the Session's Event Log ends with the reply {string}",
    async (reply: string) => {
      const w = world()
      await poll(async () => (await w.eventLog()).at(-1)?.event.type).toBe(
        "run_settled"
      )
      const log = await w.eventLog()
      const lastPrompt = log.findLastIndex((e) => e.event.type === "prompted")
      expect(textOf(log.slice(lastPrompt))).toBe(reply)
    }
  )

  step("the Client receives only the Events it missed, in order", async () => {
    const w = world()
    const { attachment, heard, seen } = w.client!
    const log = await w.eventLog()
    const missed = log.filter((e) => e.sequence > (seen?.sequence ?? 0))
    expect(missed.length).toBeGreaterThan(0)
    // What crossed the wire, not only what the Client kept of it.
    expect(attachment.lastCatchUp).toEqual({ kind: "replay", events: missed })
    expect(heard).toEqual(missed)
  })

  step(
    "the Client's conversation ends with the reply {string}",
    (reply: string) => {
      const items = world().client!.attachment.conversation.items
      expect(items.at(-1)).toMatchObject({ kind: "message", text: reply })
    }
  )
}
