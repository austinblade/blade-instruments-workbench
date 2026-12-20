import {
  foldEvents,
  type ModelChoice,
  type ThinkingLevel,
} from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for choosing a Model, at the `@host` Seam. Anthropic is signed in
 * and offers Claude Sonnet and Claude Opus; the Fake Runtime's `requests`
 * says what each model request ran on.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

const PROJECT = "~/dev/tally"

/** A Model by the name a Scenario calls it, at `thinking`. */
const choice = (name: string, thinking: string = "medium"): ModelChoice => ({
  providerId: "anthropic",
  modelId: name.toLowerCase().replaceAll(" ", "-"),
  thinking: thinking as ThinkingLevel,
})

/** Anthropic is signed in, and offers Claude Sonnet and Claude Opus. */
async function signedIn() {
  const w = world()
  if ((await w.runtime.models()).length > 0) return
  w.runtime.offers("anthropic", [
    { id: "claude-sonnet", name: "Claude Sonnet" },
    { id: "claude-opus", name: "Claude Opus" },
  ])
  await w.runtime.signIn(
    "anthropic",
    { method: "api_key", key: "sk-ant-test" },
    () => {}
  ).finished
}

/** Open a Session in the Project, on `model` or the Default Model. */
async function open(model?: ModelChoice) {
  const w = world()
  await signedIn()
  w.project(PROJECT)
  return (await w.mine()).open(PROJECT, model)
}

/** What a Session runs on, as its Conversation says. */
const runsOn = async (sessionId: string) =>
  foldEvents((await world().eventLog(sessionId)).map((l) => l.event)).model

/** The model requests a Session's Agent made. */
const requests = (sessionId: string) =>
  world()
    .runtime.requests.filter((r) => r.sessionId === sessionId)
    .map((r) => r.model)

const settled = async (sessionId: string) =>
  (await world().eventLog(sessionId)).some(
    (l) => l.event.type === "run_settled"
  )

export const modelSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("the default model is {string}", async (name: string) => {
    await signedIn()
    await (await world().mine()).saveDefaultModel(choice(name))
  })

  step("a Session is working on {string}", async (name: string) => {
    const w = world()
    w.sessionId = await open(choice(name))
    w.runtime.willReply(["I'll add the flag.", "Done."], { pause: "between" })
    await (await w.mine()).prompt(w.session(), "Add a --json flag")
    await poll(() => w.runtime.waiting).toBe(true)
  })

  step("another Session is open on {string}", async (name: string) => {
    world().otherSessionId = await open(choice(name))
  })

  // ---- When ----------------------------------------------------------------

  step(
    "I start a Session with {string} and {string} thinking",
    async (name: string, thinking: string) => {
      const w = world()
      w.sessionId = await open(choice(name, thinking))
      await (await w.mine()).prompt(w.session(), "Add a --json flag")
    }
  )

  step(
    "I choose {string} before the Agent's next model request",
    async (name: string) => {
      const w = world()
      await (await w.mine()).chooseModel(w.session(), choice(name))
      w.runtime.letReply()
    }
  )

  step(
    "I save {string} and {string} thinking as the default",
    async (name: string, thinking: string) => {
      await (await world().mine()).saveDefaultModel(choice(name, thinking))
    }
  )

  // ---- Then ----------------------------------------------------------------

  step(
    "its first Prompt runs on {string} with {string} thinking",
    async (name: string, thinking: string) => {
      const id = world().session()
      await poll(() => settled(id)).toBe(true)
      expect(requests(id)[0]).toEqual(choice(name, thinking))
    }
  )

  step("the default model is still {string}", async (name: string) => {
    const { default: model } = await (await world().mine()).listModels()
    expect(model?.modelId).toBe(choice(name).modelId)
  })

  step("that request uses {string}", async (name: string) => {
    const id = world().session()
    await poll(() => settled(id)).toBe(true)
    expect(requests(id).at(-1)?.modelId).toBe(choice(name).modelId)
  })

  step("the Run is not restarted", async () => {
    const w = world()
    const log = (await w.eventLog()).map((l) => l.event.type)
    expect(log.filter((type) => type === "run_started")).toHaveLength(1)
    expect(log.filter((type) => type === "prompted")).toHaveLength(1)
  })

  step(
    "a new Session starts with {string} and {string} thinking",
    async (name: string, thinking: string) => {
      expect(await runsOn(await open())).toEqual(choice(name, thinking))
    }
  )

  step("the other open Session still uses {string}", async (name: string) => {
    expect((await runsOn(world().otherSessionId!))?.modelId).toBe(
      choice(name).modelId
    )
  })
}
