import { foldEvents } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for steering a Run, at the `@host` Seam. The Fake Runtime's Agent
 * waits to be let go on each Run, so a Scenario says when it moves; what
 * it read is the Fake Runtime's `received`.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** The Agent's next Run works until I let it go on. */
const keepsWorking = () =>
  world().runtime.willReply(["Done."], { pause: "before" })

/** What the Session's Agent read, in order, as `as` says. */
const received = (as?: "prompt" | "steer") => {
  const w = world()
  return w.runtime.received
    .filter((r) => r.sessionId === w.sessionId && (!as || r.as === as))
    .map((r) => r.text)
}

/** The Session's Conversation, as a Client that saw every Event reads it. */
const conversation = async () =>
  foldEvents((await world().eventLog()).map((logged) => logged.event))

const events = async () =>
  (await world().eventLog()).map((logged) => logged.event)

async function send(text: string, waiting: "steer" | "queue") {
  const w = world()
  await (await w.mine()).prompt(w.session(), text, waiting)
}

/** Let the waiting Agent go on, and wait for the Run to settle. */
async function settle() {
  const w = world()
  const settled = (await events()).filter((e) => e.type === "run_settled")
  await poll(() => w.runtime.waiting).toBe(true)
  w.runtime.letReply()
  await poll(
    async () => (await events()).filter((e) => e.type === "run_settled").length
  ).toBeGreaterThan(settled.length)
}

export const steeringSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("a Session in {string} whose Agent is working", async (path: string) => {
    const w = world()
    w.project(path)
    const mine = await w.mine()
    w.sessionId = await mine.open(path)
    keepsWorking()
    await mine.prompt(w.session(), "Add a --json flag")
    await poll(async () => (await w.listed())?.status).toBe("working")
  })

  // ---- When ----------------------------------------------------------------

  step("I steer with {string}", (text: string) => send(text, "steer"))

  step("I queue {string}", async (text: string) => {
    // Its Run, when it starts, works until I let it go on too.
    keepsWorking()
    await send(text, "queue")
  })

  step("the Run settles", settle)

  step("I remove {string}", async (text: string) => {
    const w = world()
    const waiting = (await conversation()).waiting.find((p) => p.text === text)
    if (!waiting) throw new Error(`"${text}" isn't waiting`)
    await (await w.mine()).removePrompt(w.session(), waiting.id)
  })

  step("the Agent works through what is waiting", async () => {
    const w = world()
    const deadline = Date.now() + 3000
    for (;;) {
      const { status, waiting } = await conversation()
      if (status === "idle" && waiting.length === 0) return
      if (Date.now() > deadline) throw new Error("The Agent didn't settle")
      if (w.runtime.waiting) w.runtime.letReply()
      await new Promise((later) => setTimeout(later, 10))
    }
  })

  step("I stop the Run", async () => {
    const w = world()
    w.returned = await (await w.mine()).stopRun(w.session())
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the Agent receives {string} before the Run settles",
    async (text: string) => {
      await settle()
      expect(received("steer")).toContain(text)
      const log = await events()
      const read = log.findIndex((e) => e.type === "steered" && e.text === text)
      expect(read).toBeGreaterThan(-1)
      expect(read).toBeLessThan(log.findIndex((e) => e.type === "run_settled"))
    }
  )

  step("the Conversation shows {string} as steered", async (text: string) => {
    expect((await conversation()).items).toContainEqual({
      kind: "prompt",
      text,
      steered: true,
    })
  })

  // A Prompt it read, or an answer to its Question (questions.ts).
  step("the Agent receives {string}", async (text: string) => {
    const w = world()
    const answers = () =>
      w.runtime.answers
        .filter((a) => a.sessionId === w.sessionId)
        .map((a) => a.answer)
    await poll(() => [...received(), ...answers()]).toContain(text)
  })

  step(
    "the Agent receives {string} then {string}",
    (first: string, then: string) => {
      expect(received().filter((t) => t === first || t === then)).toEqual([
        first,
        then,
      ])
    }
  )

  step("the Agent never receives {string}", (text: string) => {
    expect(received()).not.toContain(text)
  })

  step("the Run settles as stopped", async () => {
    await poll(async () => (await events()).at(-1)).toEqual({
      type: "run_settled",
      stopped: true,
      at: expect.any(Number),
    })
  })
}
