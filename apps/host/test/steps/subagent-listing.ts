import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"
import { subagent, subagentId } from "./subagents.ts"

/*
 * Steps for how a Subagent is listed, at the `@host` Seam: what it has
 * used, and whether its Worktree was merged, as any Client reads them
 * from the Session list without attaching to it.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

export const subagentListingSteps: Steps = (step) => {
  step(
    "{string}'s Agent says it has used {int} tokens, costing ${number}",
    async (agent: string, tokens: number, cost: number) => {
      world().runtime.reportUsage(await subagentId(agent), { tokens, cost })
    }
  )

  step(
    "{string} is listed as having used {int} tokens, costing ${number}",
    async (agent: string, tokens: number, cost: number) => {
      await poll(async () => (await subagent(agent))?.usage).toEqual({
        tokens,
        cost,
      })
    }
  )

  step("{string} is listed as merged", async (agent: string) => {
    await poll(async () => (await subagent(agent))?.subagent?.merged).toBe(true)
  })
}
