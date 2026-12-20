import { afterEach, describe, expect, test } from "vitest"

import {
  asked,
  textOf,
  untilSettled,
  type ContractHarness,
} from "./contract-harness.ts"

/** The Contract Suite's Questions (contexts/sessions/CONTEXT.md: Question). */
export function questionsContract(
  name: string,
  setup: () => Promise<ContractHarness>
) {
  describe(`${name} passes the Agent Runtime's Contract Suite: Questions`, () => {
    let harness: ContractHarness
    const start = async () => (harness = await setup())
    afterEach(async () => harness?.dispose?.())

    test("a Question arrives as an Event, and its answer reaches the Agent", async () => {
      const { runtime, directory, willAsk } = await start()
      const { id } = await runtime.open(directory)
      willAsk("Run rm -rf dist?", ["Allow once", "Block"])
      const { events, settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Clean the build output")
      const question = await asked(events)
      expect(question).toMatchObject({
        title: "Run rm -rf dist?",
        kind: "choose",
        choices: ["Allow once", "Block"],
      })
      await runtime.answer(id, question.id, "Allow once")
      const all = await settled
      expect(all.filter((e) => e.type === "run_started")).toHaveLength(1)
      expect(textOf(all)).toBe("Allow once")
    })

    test("a Question answered with nothing goes on without an answer", async () => {
      const { runtime, directory, willAsk } = await start()
      const { id } = await runtime.open(directory)
      willAsk("Run rm -rf dist?", ["Allow once", "Block"])
      const { events, settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Clean the build output")
      await runtime.answer(id, (await asked(events)).id)
      expect(textOf(await settled)).toBe("No answer")
    })

    test("an answer to a Question no longer asked is ignored", async () => {
      const { runtime, directory, willAsk } = await start()
      const { id } = await runtime.open(directory)
      willAsk("Run rm -rf dist?", ["Allow once", "Block"])
      const { events, settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "Clean the build output")
      const question = await asked(events)
      await runtime.answer(id, question.id, "Block")
      await settled
      await runtime.answer(id, question.id, "Allow once")
    })
  })
}
