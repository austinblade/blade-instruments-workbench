import { afterEach, describe, expect, test } from "vitest"

import {
  textOf,
  untilSettled,
  type ContractHarness,
} from "./contract-harness.ts"
import type { AgentRuntime } from "./port.ts"

/*
 * The Contract Suite's Sites (adr/0017): what a Session's Agent was started
 * to reach. Both harnesses' provider is Anthropic, whose models are at
 * api.anthropic.com.
 */

const signInWithKey = (runtime: AgentRuntime, provider: string, key: string) =>
  runtime.signIn(provider, { method: "api_key", key }, () => {}).finished

const hosts = (runtime: AgentRuntime, sessionId: string) =>
  runtime.reaches(sessionId).map((site) => site.host)

export function sitesContract(
  name: string,
  setup: () => Promise<ContractHarness>
) {
  describe(`${name} passes the Agent Runtime's Contract Suite: the Sites its Agents reach`, () => {
    let harness: ContractHarness
    const start = async () => (harness = await setup())
    afterEach(async () => harness?.dispose?.())

    /** The hosts its process was started for agree with what it says. */
    const startedFor = (sessionId: string) => {
      if (!harness.startedReaching) return
      expect(harness.startedReaching(sessionId)).toEqual(
        hosts(harness.runtime, sessionId)
      )
    }

    test("an Agent signed in to nothing reaches no provider", async () => {
      const { runtime, directory } = await start()
      const { id } = await runtime.open(directory)
      expect(runtime.reaches(id)).toEqual([])
      startedFor(id)
    })

    test("a Session's Agent reaches the providers signed in to when it started", async () => {
      const { runtime, directory, provider, apiKey } = await start()
      await signInWithKey(runtime, provider, apiKey)
      const { id } = await runtime.open(directory)
      expect(runtime.reaches(id)).toContainEqual({
        host: "api.anthropic.com",
        for: "Anthropic",
      })
      startedFor(id)
    })

    test("an Agent started before a Sign-in reaches it from its next Prompt, and replies", async () => {
      const { runtime, directory, provider, apiKey, willReply } = await start()
      const { id } = await runtime.open(directory)
      await signInWithKey(runtime, provider, apiKey)
      expect(hosts(runtime, id)).not.toContain("api.anthropic.com")
      willReply("Carried on.")
      const { events, settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Carry on")
      await settled
      expect(hosts(runtime, id)).toContain("api.anthropic.com")
      startedFor(id)
      expect(textOf(events)).toBe("Carried on.")
    })

    test("an Agent started before a Sign-out stops reaching it from its next Prompt", async () => {
      const { runtime, directory, provider, apiKey, willReply } = await start()
      await signInWithKey(runtime, provider, apiKey)
      const { id } = await runtime.open(directory)
      await runtime.signOut(provider)
      willReply("Done.")
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Carry on")
      await settled
      expect(hosts(runtime, id)).not.toContain("api.anthropic.com")
      startedFor(id)
    })
  })
}
