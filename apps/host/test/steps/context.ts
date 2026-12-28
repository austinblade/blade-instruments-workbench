import { foldEvents, type Event } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for See the context at the `@host` Seam (adr/0016). Anthropic
 * offers a Model for each window a Scenario names. The Fake Runtime's
 * Agent reaches a context size where its script says `{ context }`, and
 * records where the Host told each Session to compact (`compactAt`, null
 * for not at all) and every Compaction it made (`compactions`).
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

const PROJECT = "~/tally"

/** Tokens, as a Scenario writes them: "400k", "1M". */
export const tokens = (written: string) => {
  const match = /^(\d+(?:\.\d+)?)([kM])$/.exec(written)
  if (!match) throw new Error(`Not a token count: ${written}`)
  return Number(match[1]) * (match[2] === "M" ? 1_000_000 : 1_000)
}

/** The Models Anthropic offers, by name, with their windows. */
export const MODELS = [
  { id: "claude-opus-5-5", name: "Claude Opus 5.5", window: 1_000_000 },
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", window: 200_000 },
  { id: "local-128k", name: "Local", window: 128_000 },
]
const byName = (name: string) => {
  const model = MODELS.find((m) => m.name === name)
  if (!model) throw new Error(`No Model ${name}`)
  return model
}
const byWindow = (window: string) => {
  const model = MODELS.find((m) => m.window === tokens(window))
  if (!model) throw new Error(`No Model with a ${window} window`)
  return model
}
const choice = (model: { id: string }) => ({
  providerId: "anthropic",
  modelId: model.id,
  thinking: "medium" as const,
})

/** Why a Compaction happened, as a Scenario says it. */
const REASONS: Record<string, string> = {
  "at the budget": "budget",
  "the context was too long": "too_long",
  "you asked": "asked",
}

export async function signedIn() {
  const w = world()
  if ((await w.runtime.models()).length > 0) return
  w.runtime.offers("anthropic", MODELS)
  await w.runtime.signIn(
    "anthropic",
    { method: "api_key", key: "sk-ant-test" },
    () => {}
  ).finished
}

/** Open a Session on `model`; it is the Session the Scenario is about. */
export async function open(model = MODELS[0]!) {
  const w = world()
  await signedIn()
  w.project(PROJECT)
  w.sessionId = await (await w.mine()).open(PROJECT, choice(model))
  return w.sessionId
}

/** Prompt the Session, and wait for its Run to settle. */
export async function promptAndSettle(text = "Port the parser") {
  const w = world()
  await (await w.mine()).prompt(w.session(), text)
  await poll(async () => (await w.listed())?.status).not.toBe("working")
}

/**
 * Prompt the Session; its Agent waits between each part of its reply, or,
 * with no pause, in the middle of a turn, on a Tool Call that holds.
 */
async function working(
  parts: unknown[],
  pause: "between" | "none" = "between"
) {
  const w = world()
  w.runtime.willReply(parts as never, { pause })
  await (await w.mine()).prompt(w.session(), "Port the parser")
  await poll(() => w.runtime.waiting).toBe(true)
}

/** Where the Host last told `sessionId`'s Agent to compact. */
const compactsAt = (sessionId = world().session()) =>
  world().runtime.compaction.budgets.get(sessionId)

const compactions = (sessionId = world().session()) =>
  world().runtime.compaction.compactions.filter(
    (c) => c.sessionId === sessionId
  )

export const events = async (sessionId = world().session()) =>
  (await world().eventLog(sessionId)).map(({ event }) => event)

const types = (log: Event[]) => log.map((e) => e.type)

/** The Run carried on past its one Compaction, to its end. */
async function carriedOn() {
  const w = world()
  w.runtime.letReply()
  await poll(async () => types(await events()).at(-1)).toBe("run_settled")
  const log = await events()
  const at = types(log).indexOf("compacted")
  expect(at).toBeGreaterThan(-1)
  expect(types(log).filter((t) => t === "run_started")).toHaveLength(1)
  expect(types(log).filter((t) => t === "prompted")).toHaveLength(1)
  // The Agent wrote more after it compacted, within the same Run.
  expect(types(log.slice(at)).includes("message_text")).toBe(true)
}

export const contextSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("the Context Budget is the default", async () => {
    await signedIn()
  })

  step("the Context Budget is {word}", async (budget: string) => {
    await signedIn()
    await (await world().mine()).setContextBudget(tokens(budget))
  })

  step(
    "{string} has a Context Budget of its own of {word}",
    async (name: string, budget: string) => {
      await signedIn()
      await (
        await world().mine()
      ).setModelBudget(choice(byName(name)), tokens(budget))
    }
  )

  step(
    "a Session is working with a Context Budget of {word}",
    async (budget: string) => {
      await signedIn()
      await (await world().mine()).setContextBudget(tokens(budget))
      await open(byWindow("1M"))
      await working([
        { context: tokens(budget) - 20_000 },
        { context: tokens(budget) + 1_000 },
        "Done.",
      ])
    }
  )

  step("a Session is working", async () => {
    await open()
    await working(
      [{ tool: "bash", target: "pnpm test", holds: true }, "Done."],
      "none"
    )
  })

  step(
    "a Session on a Model with a {word} window has {word} tokens of context",
    async (window: string, context: string) => {
      await open(byWindow(window))
      world().runtime.willReply([
        {
          context: tokens(context),
          cacheRead: tokens(context) - 12_000,
          cacheWrite: 12_000,
        },
        "Done.",
      ])
      await promptAndSettle()
    }
  )

  step("a Session compacted at the budget", async () => {
    await open()
    world().runtime.willReply([{ context: 401_000 }, "Done."])
    await promptAndSettle()
    await poll(() => compactions().length).toBe(1)
  })

  step(
    "a Session is idle with {word} tokens of context",
    async (context: string) => {
      await open()
      world().runtime.willReply([{ context: tokens(context) }, "Done."])
      await promptAndSettle()
    }
  )

  step("I have stopped a Session compacting automatically", async () => {
    const w = world()
    await open()
    await (await w.mine()).compactAutomatically(false, w.session())
  })

  step("an open Session that compacts automatically", async () => {
    const w = world()
    w.otherSessionId = await open()
    expect(compactsAt(w.otherSessionId)).toBe(400_000)
  })

  // ---- When ----------------------------------------------------------------

  step(
    "I give {string}, with a {word} window, a Context Budget of {word}",
    async (name: string, _window: string, budget: string) => {
      const w = world()
      await signedIn()
      try {
        await (
          await w.mine()
        ).setModelBudget(choice(byName(name)), tokens(budget))
      } catch (error) {
        w.refused = (error as Error).message
      }
    }
  )

  step("a turn takes its context past {word}", () => {
    // The script already holds the turn: let the Agent take it.
    world().runtime.letReply()
  })

  step("the Model refuses a request because the context is too long", () => {
    world().runtime.letReply([{ tooLong: true }, "Done."] as never)
  })

  step("I compact it now", async () => {
    const w = world()
    await (await w.mine()).compact(w.session())
  })

  step("its context passes its Context Budget", async () => {
    world().runtime.willReply([{ context: 401_000 }, "Done."])
    await promptAndSettle()
  })

  step("I turn off compacting automatically in Settings", async () => {
    await (await world().mine()).compactAutomatically(false)
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "a Session on a Model with a {word} window compacts at {word}",
    async (window: string, at: string) => {
      expect(compactsAt(await open(byWindow(window)))).toBe(tokens(at))
    }
  )

  step(
    [
      "a Session on {string} compacts at {word}",
      "{string} still compacts at {word}",
    ],
    async (name: string, at: string) => {
      expect(compactsAt(await open(byName(name)))).toBe(tokens(at))
    }
  )

  step("it is refused, naming the window", () => {
    expect(world().refused).toMatch(/200k/)
  })

  step("the Agent compacts before its next model request", async () => {
    await poll(() => compactions().map((c) => c.reason)).toEqual(["budget"])
    const log = await events()
    const at = types(log).indexOf("compacted")
    // Nothing the Agent wrote after the turn that passed the budget comes
    // before the Compaction.
    expect(types(log.slice(0, at)).includes("message_text")).toBe(false)
    expect(log[at]).toMatchObject({ before: 401_000 })
  })

  step("the same Run carries on after the Compaction", carriedOn)

  step(
    "the Agent compacts, giving {string} as the reason",
    async (reason: string) => {
      await poll(() => compactions().map((c) => c.reason)).toEqual([
        REASONS[reason],
      ])
      await poll(async () =>
        (await events()).find((e) => e.type === "compacted")
      ).toMatchObject({ reason: REASONS[reason] })
    }
  )

  step("the request is retried in the same Run", async () => {
    const w = world()
    await poll(async () => types(await events()).at(-1)).toBe("run_settled")
    const log = await events()
    expect(types(log).filter((t) => t === "run_started")).toHaveLength(1)
    // The refused request, then the same request again after compacting.
    expect(
      w.runtime.requests.filter((r) => r.sessionId === w.session()).length
    ).toBeGreaterThanOrEqual(3)
    expect(types(log).at(types(log).indexOf("compacted") + 1)).not.toBe(
      "run_settled"
    )
  })

  step(
    "its Usage reads {word} tokens of context, a {word} window and a {word} budget",
    async (context: string, window: string, budget: string) => {
      expect(foldEvents(await events()).usage).toMatchObject({
        contextTokens: tokens(context),
        window: tokens(window),
        budget: tokens(budget),
      })
    }
  )

  step(
    "the tokens its last request read from and wrote to the cache",
    async () => {
      expect(foldEvents(await events()).usage).toMatchObject({
        cacheRead: 140_000,
        cacheWrite: 12_000,
      })
    }
  )

  step(
    "the Session's Transcript still marks the Compaction, with its sizes",
    async () => {
      expect(
        (await events()).find((e) => e.type === "compacted")
      ).toMatchObject({ before: 401_000, after: expect.any(Number) })
    }
  )

  step("its reason is still {string}", async (reason: string) => {
    expect((await events()).find((e) => e.type === "compacted")).toMatchObject({
      reason: REASONS[reason],
    })
  })

  step("the Agent compacts when its current turn ends", async () => {
    const w = world()
    // It hasn't compacted mid-turn: the Agent is still waiting on it.
    expect(compactions()).toEqual([])
    w.runtime.letReply()
    await poll(() => compactions().map((c) => c.reason)).toEqual(["asked"])
  })

  step("the Agent doesn't compact", async () => {
    expect(compactsAt()).toBeNull()
    expect(compactions()).toEqual([])
  })

  step("other Sessions still compact at their budget", async () => {
    expect(compactsAt(await open())).toBe(400_000)
  })

  step("a new Session doesn't compact automatically", async () => {
    expect(compactsAt(await open())).toBeNull()
  })

  step("the open Session still does", async () => {
    const w = world()
    w.sessionId = w.otherSessionId
    await promptAndSettle()
    expect(compactsAt(w.otherSessionId)).toBe(400_000)
  })
}
