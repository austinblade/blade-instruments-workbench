import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for Updating the Workbench, at the `@desktop` Seam: Desktop on a
 * local update feed, restarting onto what it fetched. Installing is the
 * system's: here, Desktop opens again as the new version.
 */

const NEXT = "0.0.0-next"

export const updateSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("Desktop has downloaded a new version", async () => {
    const w = world()
    w.publish(NEXT)
    await w.openDesktop()
    expect(await w.workbench.updateReady()).toBe(true)
    w.host = await w.runningHost()
  })

  step("a Session in {string}", async (path: string) => {
    const w = world()
    await w.openSession(w.project(path))
    w.sessionIn = path
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "Desktop shows the Workbench from a Host of the new version",
    async () => {
      const w = world()
      await w.relaunchedAs(NEXT)
      expect(await w.workbench.shown()).toBe(true)
      expect((await w.health(w.workbench.origin)).version).toBe(NEXT)
      // Replaced: the Host of the old version has stopped.
      expect(w.workbench.origin).not.toBe(w.host!.origin)
      await expect
        .poll(() => w.isRunning(w.host!.pid), { timeout: 10_000 })
        .toBe(false)
    }
  )
}
