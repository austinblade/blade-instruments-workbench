import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"
import { subagentId } from "./subagents.ts"

/*
 * Steps for Suggested Prompts at the `@host` Seam. The Fake Runtime's
 * Agent guesses as a Scenario scripts it, and records each Session it was
 * asked to guess in. What the Session suggests is read as a Client that
 * attaches now reads it: Progress, never in the Event Log.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** Long enough for a guess the Host would ask for to be asked for. */
const settleDown = () => new Promise((resolve) => setTimeout(resolve, 100))

/** The Sessions `sessionId`'s Agent was asked to guess in, so far. */
const guesses = (sessionId = world().session()) =>
  world().runtime.guessed.filter((id) => id === sessionId).length

/** What the Session suggests, as a Client attaching now catches up on it. */
async function suggested() {
  const w = world()
  const client = await w.connect()
  await client.listSessions()
  const catchUp = await client.request({
    type: "attach",
    sessionId: w.session(),
  })
  await client.close()
  if (catchUp.kind !== "fresh")
    throw new Error("The Host didn't catch up fresh")
  return catchUp.conversation.suggested ?? null
}

/** The Session's Run is over, and whatever follows it has had its chance. */
async function settled() {
  const w = world()
  await poll(async () => (await w.listed())?.status).toBe("idle")
  await settleDown()
}

export const suggestingSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("the Agent will guess {string}", (text: string) =>
    world().runtime.willGuess(text)
  )

  step("the Agent will guess {string} when I let it", (text: string) =>
    world().runtime.willGuess(text, { held: true })
  )

  step("the Agent can't guess", () =>
    world().runtime.willGuess(new Error("The model didn't answer"))
  )

  step("Suggest a next Prompt is off", async () => {
    await (await world().mine()).setSuggesting(false)
  })

  // ---- When ----------------------------------------------------------------

  step("I let the Agent guess", async () => {
    // Once the Run my Prompt started is over too, so only its age stops it.
    await settled()
    world().runtime.letGuess()
  })

  // ---- Then ----------------------------------------------------------------

  step("the Agent was asked for a guess", async () => {
    await poll(() => guesses()).toBeGreaterThan(0)
  })

  step("the Agent was asked for {int} guess", async (count: number) => {
    await poll(() => guesses()).toBe(count)
    await settleDown()
    expect(guesses()).toBe(count)
  })

  step("the Agent wasn't asked for a guess", async () => {
    await settled()
    expect(guesses()).toBe(0)
  })

  step("{string} wasn't asked for a guess", async (agent: string) => {
    const id = await subagentId(agent)
    await settleDown()
    expect(guesses(id)).toBe(0)
  })

  step("the Session suggests {string}", async (text: string) => {
    await poll(suggested).toBe(text)
  })

  step("the Session suggests nothing", async () => {
    await settled()
    expect(await suggested()).toBeNull()
  })

  step("the Host has Suggest a next Prompt off", async () => {
    expect(await (await world().mine()).suggesting()).toBe(false)
  })
}
