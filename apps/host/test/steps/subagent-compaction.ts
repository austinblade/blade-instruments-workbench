import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"
import { described, hostFolder, writeAgent } from "./agents.ts"
import { events, MODELS, open, signedIn, tokens } from "./context.ts"
import { delegate, delegateTo, subagent, subagentId } from "./subagents.ts"

/*
 * Steps for a Subagent and its Context Budget at the `@host` Seam
 * (adr/0016): what the Agent is told when it delegates, and what a
 * Subagent that compacted says of it. The Fake Runtime's `compacts` makes
 * a Subagent's Agent compact at once.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

const compactions = (sessionId: string) =>
  world().runtime.compaction.compactions.filter(
    (c) => c.sessionId === sessionId
  )

/** The Delegation tool, as the Session's Agent was offered it. */
const delegation = () => {
  const w = world()
  return w.runtime.offeredTools
    .get(w.session())
    ?.find((t) => t.name === "delegate")
}

export const subagentCompactionSteps: Steps = (step) => {
  step(
    "the Host has the Agent {string}, offered to delegate to, on a Model that compacts at {word}",
    async (name: string, at: string) => {
      await signedIn()
      const model = MODELS.find(
        (m) => Math.min(400_000, m.window * 0.8) === tokens(at)
      )
      if (!model) throw new Error(`No Model compacts at ${at}`)
      writeAgent(hostFolder(), name, [
        described(name),
        "offered: delegate",
        "tools: read, search",
        `model: anthropic/${model.id}`,
      ])
    }
  )

  step(
    "a Session whose Agent delegated to {string} with {string}",
    async (agent: string, brief: string) => {
      const w = world()
      await signedIn()
      delegateTo(agent)
      w.runtime.willReplyAs(agent, [`${agent} is looking.`, "…"], {
        pause: "between",
      })
      await open()
      expect((await delegate([agent, brief])).isError).toBeFalsy()
      await poll(async () => (await subagent(agent))?.status).toBe("working")
    }
  )

  step("{string} compacts twice and settles", async (agent: string) => {
    const w = world()
    const id = await subagentId(agent)
    void w.runtime.compaction.compact(id, "budget")
    void w.runtime.compaction.compact(id, "budget")
    w.runtime.letReply([`${agent} found it.`], id)
    await poll(
      async () => (await subagent(agent))?.subagent?.report
    ).toBeTruthy()
  })

  step("{string} compacts", async (agent: string) => {
    const w = world()
    const id = await subagentId(agent)
    void w.runtime.compaction.compact(id, "budget")
    await poll(() => compactions(id).length).toBe(1)
  })

  step(
    "its Agent is told {string} compacts at {word}",
    (agent: string, at: string) => {
      expect(delegation()?.description).toMatch(
        new RegExp(`${agent}[^\\n]*compacts at ${at}`)
      )
    }
  )

  step(
    "it is told to split work across more Subagents rather than give one a long task",
    () => {
      expect(delegation()?.description).toMatch(/split/i)
    }
  )

  step("{string}'s Report says it compacted twice", async (agent: string) => {
    expect((await subagent(agent))?.compactions).toBe(2)
    await poll(async () =>
      (await events()).flatMap((e) => (e.type === "prompted" ? [e.text] : []))
    ).toContainEqual(expect.stringMatching(/compacted 2 times/))
  })

  step(
    "{string}'s context still holds {string}, word for word",
    async (agent: string, brief: string) => {
      const [compaction] = compactions(await subagentId(agent))
      expect(compaction?.kept.prompts.join("\n")).toContain(brief)
    }
  )
}
