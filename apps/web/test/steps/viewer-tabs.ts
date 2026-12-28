import { expect, vi } from "vitest"
import { page } from "vitest/browser"

import type { Steps } from "../features"

/*
 * Steps for the Canvas Tabs the Viewer's documents have (View documents),
 * at the `@web` Seam.
 */

const tabs = () => [
  ...document.querySelectorAll<HTMLElement>(
    "[data-slot=workbench-tabs][data-side=right] [role=tab]"
  ),
]
const names = () => tabs().map((tab) => tab.textContent?.trim())

/** Close a Tab, answering what it asks about unsaved edits. */
async function close(name: string, discard: boolean) {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(discard)
  try {
    await page
      .getByRole("button", { name: `Close ${name}`, exact: true })
      .click()
    expect(confirm).toHaveBeenCalledOnce()
  } finally {
    confirm.mockRestore()
  }
}

export const viewerTabsSteps: Steps = (step) => {
  step("the only Canvas Tab is {string}", async (name: string) => {
    await expect.poll(names).toEqual([name])
  })
  step(
    "the Canvas Tabs are {string} and {string}",
    async (a: string, b: string) => {
      await expect.poll(names).toEqual([a, b])
    }
  )
  step("no Canvas Tab's name is cut short", () => {
    for (const tab of tabs()) {
      const name = tab.querySelector("span")!
      expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth)
    }
  })
  step(
    "the {string} Tab has the {string} symbol",
    async (name: string, type: string) => {
      await expect
        .poll(() =>
          tabs()
            .find((tab) => tab.textContent?.trim() === name)
            ?.querySelector("svg")
            ?.getAttribute("data-document-type")
        )
        .toBe(type)
    }
  )
  step("Source still holds {string}", async (text: string) => {
    await expect
      .element(page.getByRole("textbox", { name: "Source editor" }))
      .toHaveTextContent(text)
  })
  step("I close the Canvas Tab {string} but keep my edits", (name: string) =>
    close(name, false)
  )
  step("I close the Canvas Tab {string} and discard my edits", (name: string) =>
    close(name, true)
  )
}
