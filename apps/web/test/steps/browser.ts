import { expect } from "vitest"
import { page } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"
import { start } from "./extensions"

/*
 * Steps for Use the browser, at the `@web` Seam: the Browser's View over a
 * Desktop whose Pages a Scenario says (fake-desktop.ts), and what the Host
 * says its Agent does there.
 */

export const browserSteps: Steps = (step) => {
  step("a Session with the Browser open", async () => {
    const w = world()
    const { pages } = w.inDesktop()
    await start("~/dev/tally", "browser", true)
    pages.be(w.sessionId!, { url: "http://localhost:5173/new" })
    w.host.extensions.openView(w.sessionId!, "browser", "page")
    // Desktop draws the Page where the View says, once a person sees it.
    await expect.poll(() => pages.shown).toBe(w.sessionId)
  })

  step("its Agent clicks {string}", (name: string) => {
    const w = world()
    w.host.extensions.browsing(w.sessionId!, `Clicking “${name}”`)
  })

  step("the Browser says {string}", async (text: string) => {
    await expect
      .element(page.getByRole("status").filter({ hasText: text }))
      .toBeVisible()
    await expect
      .element(page.getByRole("textbox", { name: "Address" }))
      .toHaveValue("http://localhost:5173/new")
  })

  step(
    "I open a Session in {string} with the {string} Extension Enabled",
    async (path: string, id: string) => {
      const w = world()
      w.host.extensions.setEnabled(path, id, true)
      w.sessionId = w.host.openSession(path)
      // The Rail lists its Project once the Host says of it.
      await expect.poll(() => w.workbench.rail.projects.length).toBe(1)
      await w.workbench.rail.open(w.sessionId)
      await expect.poll(() => w.workbench.sessionOpen).toBe(true)
    }
  )
}
