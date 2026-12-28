import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for Titles at the `@web` Seam: a Title the Host passes on, and
 * Name Sessions automatically in Settings › General.
 */

const nameSwitch = () =>
  page.getByRole("switch", { name: "Name Sessions automatically" })

export const namingSteps: Steps = (step) => {
  step("the Agent titles it {string}", (title: string) => {
    const { host, sessionId } = world()
    host.happen(sessionId!, { type: "titled", title })
  })

  step("I turn off Name Sessions automatically", async () => {
    await userEvent.click(nameSwitch())
  })

  step("Name Sessions automatically is on", async () => {
    await expect.element(nameSwitch()).toBeChecked()
  })

  step("the Host doesn't name Sessions", async () => {
    await expect
      .poll(() => world().host.settings.naming, { timeout: 3000 })
      .toBe(false)
  })
}
