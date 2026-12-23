import { afterEach, describe, expect, test } from "vitest"

import { untilSettled, type ContractHarness } from "./contract-harness.ts"

const tdd = { name: "tdd", path: "/state/skills/tdd/SKILL.md" }
const review = { name: "code-review", path: "/tally/.agents/review/SKILL.md" }

/** The Contract Suite's Skills (port.ts: RuntimeSkill). */
export function skillsContract(
  name: string,
  setup: () => Promise<ContractHarness>
) {
  describe(`${name} passes the Agent Runtime's Contract Suite: Skills`, () => {
    let harness: ContractHarness
    const start = async () => (harness = await setup())
    afterEach(async () => harness?.dispose?.())

    test("a Session's Agent is offered the Skills it opens with, and no others", async () => {
      const { runtime, directory, offered } = await start()
      const one = await runtime.open(directory, { skills: [tdd, review] })
      const other = await runtime.open(directory)
      expect(offered(one.id)).toEqual([tdd.path, review.path])
      expect(offered(other.id)).toEqual([])
    })

    test("a resumed Session is offered the Skills it resumes with", async () => {
      const harness = await start()
      const { id } = await harness.runtime.open(harness.directory)
      const runtime = await harness.restarted()
      await runtime.resume(id, harness.directory, { skills: [tdd] })
      expect(harness.offered(id)).toEqual([tdd.path])
    })

    test("resuming a Session it has open keeps the Skills it has", async () => {
      const { runtime, directory, offered } = await start()
      const { id } = await runtime.open(directory, { skills: [tdd] })
      await runtime.resume(id, directory, { skills: [review] })
      expect(offered(id)).toEqual([tdd.path])
    })

    test("a Prompt that starts with a Skill's name asks the Agent to follow it", async () => {
      const { runtime, directory, willReply, read } = await start()
      const { id } = await runtime.open(directory, { skills: [tdd] })
      willReply("Done.")
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "/tdd add a --json flag")
      await settled
      expect(read()).toEqual([{ skill: "tdd", text: "add a --json flag" }])
    })

    test("a / that names none of the Session's Skills goes as written", async () => {
      const { runtime, directory, willReply, read } = await start()
      const { id } = await runtime.open(directory, { skills: [tdd] })
      willReply("Done.")
      const { settled } = untilSettled(runtime, id)
      await runtime.prompt(id, "/usr/bin has no git")
      await settled
      expect(read()).toEqual([{ text: "/usr/bin has no git" }])
    })
  })
}
