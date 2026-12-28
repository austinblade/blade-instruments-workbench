import { afterEach, describe, expect, test } from "vitest"

import { untilSettled, type ContractHarness } from "./contract-harness.ts"
import type { AgentEvent } from "./port.ts"

/** The two things an Agent is asked beside its conversation (port.ts). */
const ASIDES = [
  {
    says: "a guess at the person's next Prompt",
    reply: "commit this",
    will: "willGuess",
    ask: "suggest",
  },
  {
    says: "a Title",
    reply: "Export as JSON",
    will: "willTitle",
    ask: "title",
  },
] as const

/** The Contract Suite's Suggested Prompts and Titles. */
export function asidesContract(
  name: string,
  setup: () => Promise<ContractHarness>
) {
  describe(`${name} passes the Agent Runtime's Contract Suite: beside the conversation`, () => {
    let harness: ContractHarness
    afterEach(async () => harness?.dispose?.())

    /** A Session whose Run settled. */
    const start = async () => {
      harness = await setup()
      const { runtime, directory, willReply } = harness
      const { id } = await runtime.open(directory)
      willReply("Done.")
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Add a --json flag")
      await settled
      return { ...harness, runtime, id }
    }

    test.each(ASIDES)(
      "$says starts no Run, and the Agent never reads it",
      async ({ will, ask, reply }) => {
        const { runtime, id, read, ...scripted } = await start()
        const after: AgentEvent[] = []
        const stop = runtime.events(id, (event) => after.push(event))
        scripted[will](reply)
        expect(await runtime[ask](id)).toBe(reply)
        stop()
        // What the Agent says of its last Run may still come; nothing else.
        expect(after.filter((e) => e.type !== "usage")).toEqual([])
        expect(read()).toEqual([{ text: "Add a --json flag" }])
      }
    )

    test.each(ASIDES)("there may be no $ask to give", async ({ will, ask }) => {
      const { runtime, id, ...scripted } = await start()
      scripted[will](null)
      expect(await runtime[ask](id)).toBeNull()
    })
  })
}
