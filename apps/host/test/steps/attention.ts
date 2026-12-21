import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for knowing when a Session needs me, at the `@host` Seam: what the
 * Host keeps of what a person has and hasn't read.
 */

export const attentionSteps: Steps = (step) => {
  step("a Session whose Run finished while no Client watched it", async () => {
    const w = world()
    w.project("~/dev/tally")
    w.sessionId = await (await w.mine()).open(w.path("~/dev/tally"))
    w.runtime.willReply(["Done."])
    await (await w.mine()).prompt(w.session(), "Add a --json flag")
    await expect
      .poll(async () => (await w.listed())?.status, { timeout: 3000 })
      .toBe("idle")
  })

  step("the Session is listed as unread", async () => {
    expect(await world().listed()).toMatchObject({ unread: true })
  })
}
