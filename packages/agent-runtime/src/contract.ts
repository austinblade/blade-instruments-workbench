import { afterEach, describe, expect, test } from "vitest"

import type { AgentEvent, AgentRuntime } from "./port.ts"

/*
 * The Contract Suite (adr/0003): the Agent Runtime port's behaviour as tests
 * that take an Adapter. Every Adapter runs it from its own test file:
 *
 *   agentRuntimeContract("the Fake Runtime", async () => ({ runtime, ... }))
 *
 * The harness says, in the workbench's words, how to make that Adapter's
 * Agent give a reply, since only the Adapter knows how to script its Agent.
 */

export type ContractHarness = {
  runtime: AgentRuntime
  /** A folder the Agent may work in. */
  directory: string
  /** The Agent answers the next Prompt with `text`, and settles. */
  willReply(text: string): void
  /** The Agent's next Run doesn't settle until it is stopped. */
  willKeepWorking(): void
  dispose?(): Promise<void>
}

/** Every Event a Session streams until its Run settles. */
function untilSettled(runtime: AgentRuntime, sessionId: string) {
  const events: AgentEvent[] = []
  const settled = new Promise<AgentEvent[]>((done) => {
    const stop = runtime.events(sessionId, (event) => {
      events.push(event)
      if (event.type === "run_settled") {
        stop()
        done(events)
      }
    })
  })
  return { events, settled }
}

const textOf = (events: AgentEvent[]) =>
  events.flatMap((e) => (e.type === "message_text" ? [e.text] : [])).join("")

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
      expect(await runtime.list()).toContainEqual(session)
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

    test("a Session it doesn't keep is refused", async () => {
      const { runtime } = await start()
      await expect(runtime.prompt("no-such-session", "Hello")).rejects.toThrow()
    })

    test("it says which optional operations it supports", async () => {
      const { runtime } = await start()
      expect(typeof runtime.capabilities.steer).toBe("boolean")
    })
  })
}
