import { afterEach, describe, expect, test } from "vitest"

import { clampThinking, type ThinkingLevel } from "@workbench/host-api"

import {
  messageIds,
  textOf,
  thoughtOf,
  untilSettled,
  type ContractHarness,
} from "./contract-harness.ts"
import { questionsContract } from "./contract-questions.ts"
import { skillsContract } from "./contract-skills.ts"
import type {
  AgentEvent,
  AgentRuntime,
  ModelChoice,
  SignInStep,
} from "./port.ts"

export type { ContractHarness }

/*
 * The Contract Suite (adr/0003): the Agent Runtime port's behaviour as tests
 * that take an Adapter. Every Adapter runs it from its own test file:
 *
 *   agentRuntimeContract("the Fake Runtime", async () => ({ runtime, ... }))
 *
 * The harness says, in the workbench's words, how to make that Adapter's
 * Agent give a reply, since only the Adapter knows how to script its Agent.
 */

/** Sign in to `provider` with `key`, to the end. */
const signInWithKey = (runtime: AgentRuntime, provider: string, key: string) =>
  runtime.signIn(provider, { method: "api_key", key }, () => {}).finished

const signedIn = async (runtime: AgentRuntime, provider: string) =>
  (await runtime.providers()).find((p) => p.id === provider)?.signedIn

export function agentRuntimeContract(
  name: string,
  setup: () => Promise<ContractHarness>
) {
  describe(`${name} passes the Agent Runtime's Contract Suite`, () => {
    let harness: ContractHarness
    const start = async () => (harness = await setup())
    afterEach(async () => harness?.dispose?.())

    test("a Session opens in the folder it is given, and is listed", async () => {
      const { runtime, directory } = await start()
      const session = await runtime.open(directory)
      expect(session.directory).toBe(directory)
      expect(await runtime.list()).toContainEqual({
        id: session.id,
        directory,
      })
    })

    test("a Prompt's Run starts, streams the reply, then settles", async () => {
      const { runtime, directory, willReply } = await start()
      const { id } = await runtime.open(directory)
      willReply("Done.")
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      const events = await settled
      expect(events[0]).toEqual({ type: "run_started" })
      expect(events.at(-1)).toEqual({ type: "run_settled" })
      expect(textOf(events)).toBe("Done.")
    })

    test("the Agent's thinking streams, and ends before it writes", async () => {
      const { runtime, directory, willThink } = await start()
      const { id } = await runtime.open(directory)
      willThink("The rows are built in export.ts", "Done.")
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      const events = await settled
      expect(thoughtOf(events)).toBe("The rows are built in export.ts")
      const kinds = events.map((e) => e.type)
      const ended = kinds.indexOf("thinking_ended")
      expect(ended).toBeGreaterThan(kinds.indexOf("thinking_text"))
      expect(ended).toBeLessThan(kinds.indexOf("message_text"))
      expect(textOf(events)).toBe("Done.")
    })

    test("a Session's Events reach only its own listeners", async () => {
      const { runtime, directory, willReply } = await start()
      const one = await runtime.open(directory)
      const other = await runtime.open(directory)
      const heard: AgentEvent[] = []
      runtime.events(other.id, (event) => heard.push(event))
      willReply("Done.")
      const { settled } = untilSettled(runtime, one.id)
      await runtime.prompt(one.id, "Add a --json flag")
      await settled
      expect(heard).toEqual([])
    })

    test("stopping a Run settles it", async () => {
      const { runtime, directory, willKeepWorking } = await start()
      const { id } = await runtime.open(directory)
      willKeepWorking()
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      await runtime.stop(id)
      expect((await settled).at(-1)).toEqual({ type: "run_settled" })
    })

    test("a steer is read within the Run, and said so", async () => {
      const { runtime, directory, willKeepWorking, finishTurn } = await start()
      if (!runtime.capabilities.steer) return
      const { id } = await runtime.open(directory)
      willKeepWorking()
      const { events, settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      await expect.poll(() => events.length).toBeGreaterThan(0)
      await runtime.steer(id, "Call it --format")
      finishTurn("Steered.")
      const all = await settled
      expect(all.filter((e) => e.type === "run_started")).toHaveLength(1)
      expect(all).toContainEqual({ type: "steered", text: "Call it --format" })
      expect(
        textOf(all.slice(all.findIndex((e) => e.type === "steered")))
      ).toBe("Steered.")
    })

    test("steers the Agent hasn't read are taken back in order, and never read", async () => {
      const { runtime, directory, willKeepWorking } = await start()
      if (!runtime.capabilities.steer) return
      const { id } = await runtime.open(directory)
      willKeepWorking()
      const { events, settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      await expect.poll(() => events.length).toBeGreaterThan(0)
      await runtime.steer(id, "First")
      await runtime.steer(id, "Second")
      expect(await runtime.takeBackSteers(id)).toEqual(["First", "Second"])
      expect(await runtime.takeBackSteers(id)).toEqual([])
      await runtime.stop(id)
      expect((await settled).some((e) => e.type === "steered")).toBe(false)
    })

    test("stopping a Run reads no steer that was waiting", async () => {
      const { runtime, directory, willKeepWorking } = await start()
      if (!runtime.capabilities.steer) return
      const { id } = await runtime.open(directory)
      willKeepWorking()
      const { events, settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      await expect.poll(() => events.length).toBeGreaterThan(0)
      await runtime.steer(id, "Also update the README")
      await runtime.stop(id)
      const all = await settled
      expect(all.some((e) => e.type === "steered")).toBe(false)
      expect(all.filter((e) => e.type === "run_started")).toHaveLength(1)
    })

    test("a steer with no Run going is refused", async () => {
      const { runtime, directory } = await start()
      const { id } = await runtime.open(directory)
      await expect(runtime.steer(id, "Call it --format")).rejects.toThrow()
    })

    test("a Session resumes after a restart, by its id, in its folder", async () => {
      const harness = await start()
      const { id } = await harness.runtime.open(harness.directory)
      harness.willReply("Before.")
      const before = untilSettled(harness.runtime, id)
      await harness.runtime.prompt(id, "Add a --json flag")
      const earlier = messageIds(await before.settled)
      const runtime = await harness.restarted()
      const resumed = await runtime.resume(id, harness.directory)
      expect(resumed).toMatchObject({ id, directory: harness.directory })
      expect(await runtime.list()).toContainEqual({
        id,
        directory: harness.directory,
      })
      harness.willReply("Done.")
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Now add --csv")
      const events = await settled
      expect(textOf(events)).toBe("Done.")
      // A Message is told apart from the Session's earlier ones by its id.
      for (const messageId of messageIds(events))
        expect(earlier).not.toContain(messageId)
    })

    test("resuming a Session it has open gives it as it is", async () => {
      const { runtime, directory } = await start()
      const { id } = await runtime.open(directory)
      expect(await runtime.resume(id, directory)).toMatchObject({ id })
      expect(
        (await runtime.list()).filter((session) => session.id === id)
      ).toHaveLength(1)
    })

    test("a Session it doesn't keep is refused", async () => {
      const { runtime } = await start()
      await expect(runtime.prompt("no-such-session", "Hello")).rejects.toThrow()
    })

    test("a forgotten Session isn't kept, and can't be prompted", async () => {
      const { runtime, directory } = await start()
      const { id } = await runtime.open(directory)
      await runtime.forget(id)
      expect((await runtime.list()).map((session) => session.id)).not.toContain(
        id
      )
      await expect(runtime.prompt(id, "Hello")).rejects.toThrow()
    })

    test("it says which optional operations it supports", async () => {
      const { runtime } = await start()
      expect(typeof runtime.capabilities.steer).toBe("boolean")
    })
  })

  questionsContract(name, setup)
  skillsContract(name, setup)

  describe(`${name} keeps Accounts as the Contract Suite says`, () => {
    let harness: ContractHarness
    const start = async () => (harness = await setup())
    afterEach(async () => harness?.dispose?.())

    test("it lists Model Providers, each with a Method, and some popular", async () => {
      const { runtime, provider } = await start()
      const providers = await runtime.providers()
      expect(providers.every((p) => p.methods.length > 0)).toBe(true)
      expect(providers.some((p) => p.popular)).toBe(true)
      expect(providers.find((p) => p.id === provider)).toMatchObject({
        signedIn: null,
      })
    })

    test("an API key signs in, and signing out undoes it", async () => {
      const { runtime, provider, apiKey } = await start()
      expect(await signInWithKey(runtime, provider, apiKey)).toBe("signed_in")
      expect(await signedIn(runtime, provider)).toBe("api_key")
      await runtime.signOut(provider)
      expect(await signedIn(runtime, provider)).toBeNull()
    })

    test("no list of Model Providers carries a Credential", async () => {
      const { runtime, provider, apiKey } = await start()
      await signInWithKey(runtime, provider, apiKey)
      expect(JSON.stringify(await runtime.providers())).not.toContain(apiKey)
    })

    test("a browser Sign-in opens a page, and can be cancelled", async () => {
      const { runtime, provider } = await start()
      const steps: SignInStep[] = []
      const attempt = runtime.signIn(provider, { method: "browser" }, (s) =>
        steps.push(s)
      )
      await expect.poll(() => steps[0]?.kind).toBe("open_page")
      attempt.cancel()
      expect(await attempt.finished).toBe("cancelled")
      expect(await signedIn(runtime, provider)).toBeNull()
    })

    test("a waiting Session's Agent can use a new Sign-in at once", async () => {
      const { runtime, directory, provider, apiKey } = await start()
      const { id } = await runtime.open(directory)
      const heard: AgentEvent[] = []
      runtime.events(id, (event) => heard.push(event))
      expect(await runtime.usableBy(id)).not.toContain(provider)
      await signInWithKey(runtime, provider, apiKey)
      await expect.poll(() => runtime.usableBy(id)).toContain(provider)
      await runtime.signOut(provider)
      await expect.poll(() => runtime.usableBy(id)).not.toContain(provider)
      expect(heard).toEqual([])
    })

    test("a working Session's Agent uses a new Sign-in once its Run settles", async () => {
      const { runtime, directory, provider, apiKey, willKeepWorking } =
        await start()
      const { id } = await runtime.open(directory)
      willKeepWorking()
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      await signInWithKey(runtime, provider, apiKey)
      expect(await runtime.usableBy(id)).not.toContain(provider)
      await runtime.stop(id)
      await settled
      await expect.poll(() => runtime.usableBy(id)).toContain(provider)
    })
  })

  describe(`${name} chooses Models as the Contract Suite says`, () => {
    let harness: ContractHarness
    const start = async () => (harness = await setup())
    afterEach(async () => harness?.dispose?.())

    /** A signed-in provider's first Model, at `thinking` or its nearest. */
    async function signedInModel(thinking: ThinkingLevel = "high") {
      const { runtime, provider, apiKey } = harness
      await signInWithKey(runtime, provider, apiKey)
      const [model] = await runtime.models()
      if (!model) throw new Error("No Model offered after signing in")
      return {
        model,
        choice: {
          providerId: model.providerId,
          modelId: model.id,
          thinking,
        } satisfies ModelChoice,
      }
    }

    test("it offers no Model until a provider is signed in", async () => {
      const { runtime } = await start()
      expect(await runtime.models()).toEqual([])
    })

    test("it offers a signed-in provider's Models, each with its Thinking Levels", async () => {
      const { runtime, provider } = await start()
      await signedInModel()
      const models = await runtime.models()
      expect(models.length).toBeGreaterThan(0)
      expect(models.every((m) => m.providerId === provider)).toBe(true)
      expect(models.every((m) => m.thinking.length > 0)).toBe(true)
    })

    test("a Session opens on the Model it is asked to", async () => {
      const { runtime, directory } = await start()
      const { model, choice } = await signedInModel()
      const session = await runtime.open(directory, { model: choice })
      expect(session.model).toEqual({
        ...choice,
        thinking: clampThinking(model.thinking, "high"),
      })
    })

    test("choosing a Model says what the Session runs on, clamped to what it supports", async () => {
      const { runtime, directory } = await start()
      const { model, choice } = await signedInModel("max")
      const { id } = await runtime.open(directory)
      expect(await runtime.choose(id, choice)).toEqual({
        ...choice,
        thinking: clampThinking(model.thinking, "max"),
      })
    })

    test("choosing a Model while the Agent works doesn't settle its Run", async () => {
      const { runtime, directory, willKeepWorking } = await start()
      const { choice } = await signedInModel()
      const { id } = await runtime.open(directory)
      willKeepWorking()
      const { events, settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      await runtime.choose(id, choice)
      expect(events.map((e) => e.type)).not.toContain("run_settled")
      await runtime.stop(id)
      await settled
      expect(events.filter((e) => e.type === "run_started")).toHaveLength(1)
    })

    test("a guess at the person's next Prompt starts no Run, and the Agent never reads it", async () => {
      const { runtime, directory, willReply, willGuess, read } = await start()
      const { id } = await runtime.open(directory)
      willReply("Done.")
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      await settled
      const after: AgentEvent[] = []
      const stop = runtime.events(id, (event) => after.push(event))
      willGuess("commit this")
      expect(await runtime.suggest(id)).toBe("commit this")
      stop()
      // What the Agent says of its last Run may still come; nothing else.
      expect(after.filter((e) => e.type !== "usage")).toEqual([])
      expect(read()).toEqual([{ text: "Add a --json flag" }])
    })

    test("with nothing to guess, there is no Suggested Prompt", async () => {
      const { runtime, directory, willReply, willGuess } = await start()
      const { id } = await runtime.open(directory)
      willReply("Done.")
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      await settled
      willGuess(null)
      expect(await runtime.suggest(id)).toBeNull()
    })
  })
}
