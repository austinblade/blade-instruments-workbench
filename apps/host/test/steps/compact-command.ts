import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"
import { events } from "./context.ts"

/*
 * Steps for /compact at the `@host` Seam (See the context): a Workbench
 * Command, sent as a Prompt is, that the Host carries out rather than
 * sending to the Agent. The Fake Runtime records the instructions each
 * Compaction was asked to summarise with.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

const compactions = () =>
  world().runtime.compaction.compactions.filter(
    (c) => c.sessionId === world().session()
  )

export const compactCommandSteps: Steps = (step) => {
  // ---- Then ----------------------------------------------------------------

  step("the Session keeps no Prompt {string}", async (text: string) => {
    const w = world()
    await poll(() => compactions().length).toBeGreaterThan(0)
    const kept = (await events()).filter(
      (e) =>
        (e.type === "prompted" || e.type === "prompt_waiting") &&
        e.text === text
    )
    expect(kept).toEqual([])
    expect(
      w.runtime.received.filter(
        (r) => r.sessionId === w.session() && r.text === text
      )
    ).toEqual([])
  })

  step("nothing waits to be sent", async () => {
    const log = await events()
    expect(log.filter((e) => e.type === "prompt_waiting")).toEqual([])
  })

  step(
    "the Agent compacts, summarising with {string}",
    async (instructions: string) => {
      await poll(() =>
        compactions().map(({ reason, instructions }) => ({
          reason,
          instructions,
        }))
      ).toEqual([{ reason: "asked", instructions }])
    }
  )
}
