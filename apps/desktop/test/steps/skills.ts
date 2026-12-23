import { join } from "node:path"

import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for Skills and Named Agents at the `@desktop` Seam: what Desktop
 * lends them in Settings, the Host's skills or agents folder shown in the
 * system's file manager.
 */

export const skillSteps: Steps = (step) => {
  step("the Workbench in Desktop", async () => {
    const w = world()
    await w.openDesktop()
    await w.workbench.shown()
  })

  step("I open Settings at {string}", (section: string) =>
    world().workbench.openSettingsAt(section)
  )

  step("I choose {string}", (text: string) =>
    world().workbench.chooseInSettings(text)
  )

  step(
    "the Host's {word} folder is shown in the Finder",
    async (folder: string) => {
      const w = world()
      await expect
        .poll(() => w.shownFolders(), { timeout: 10_000 })
        .toEqual([join(w.stateDir, folder)])
    }
  )
}
