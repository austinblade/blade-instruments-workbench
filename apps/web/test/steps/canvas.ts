import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for The Canvas (tab strip, searchable `+` picker, per-Document
 * persistence, maximize/restore), at the `@web` Seam.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

const canvasTabs = () =>
  document.querySelector<HTMLElement>(
    "[data-slot=workbench-tabs][data-side=right]"
  )

const canvasToggle = () =>
  document.querySelector<HTMLButtonElement>(
    "button[aria-label='Hide the Canvas'], button[aria-label='Show the Canvas']"
  )

const isCanvasShown = () => {
  if (!document.querySelector("button[aria-label='Hide the Canvas']"))
    return false
  const strip = canvasTabs()
  return strip !== null && strip.getBoundingClientRect().width > 100
}

const tabPicker = () =>
  document.querySelector<HTMLElement>("[data-slot=workbench-tab-picker]")

const tabPickerInput = () =>
  tabPicker()?.querySelector<HTMLInputElement>(
    "input[aria-label='Search tabs']"
  )

const activeTabLabel = () =>
  canvasTabs()
    ?.querySelector<HTMLElement>(
      "[data-slot=workbench-tab][data-state=active] [role=tab]"
    )
    ?.textContent?.trim()

const pressOptCmdB = () => {
  const target = (document.activeElement as HTMLElement | null) ?? window
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "b",
      code: "KeyB",
      metaKey: true,
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  )
}

const openPicker = async () => {
  const btn = canvasTabs()?.querySelector<HTMLButtonElement>(
    "button[aria-label='Open a view']"
  )
  expect(btn).not.toBeNull()
  await page.elementLocator(btn!).click()
  await poll(() => tabPicker()).not.toBeNull()
}

const chooseInPicker = async (label: string) => {
  await poll(() =>
    Array.from(
      tabPicker()?.querySelectorAll<HTMLButtonElement>("[data-view]") ?? []
    ).find((el) => el.textContent?.includes(label))
  ).not.toBeUndefined()
  const item = Array.from(
    tabPicker()?.querySelectorAll<HTMLButtonElement>("[data-view]") ?? []
  ).find((el) => el.textContent?.includes(label))!
  await page.elementLocator(item).click()
  await poll(() => tabPicker()).toBeNull()
}

const offerViews = (names: string[]) => {
  world().workbench.setCanvasViews(names)
}

const openCanvasWithTabs = async (names: string[]) => {
  if (!isCanvasShown()) {
    pressOptCmdB()
    await poll(isCanvasShown).toBe(true)
  }
  for (const name of names) {
    await openPicker()
    await chooseInPicker(name)
    await poll(activeTabLabel).toBe(name)
  }
}

export const canvasSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("the Document offers no Canvas Views", () => {
    offerViews([])
  })

  step(
    "the Document offers Canvas Views {string} and {string}",
    (a: string, b: string) => {
      offerViews([a, b])
    }
  )

  step(
    "the Document offers Canvas Views {string}, {string}, and {string}",
    (a: string, b: string, c: string) => {
      offerViews([a, b, c])
    }
  )

  step("the Canvas is open", async () => {
    await openCanvasWithTabs([])
  })

  step("the Canvas is open with Tab {string}", async (name: string) => {
    await openCanvasWithTabs([name])
  })

  step(
    "the Canvas is open with Tabs {string} and {string}",
    async (a: string, b: string) => {
      await openCanvasWithTabs([a, b])
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I press Opt+Cmd+B", () => {
    pressOptCmdB()
  })

  step("I click the Canvas toggle button", async () => {
    await poll(canvasToggle).not.toBeNull()
    await page.elementLocator(canvasToggle()!).click()
  })

  step("I open the Canvas tab picker", async () => {
    await openPicker()
  })

  step("I choose {string} in the Canvas tab picker", async (label: string) => {
    await chooseInPicker(label)
  })

  step("I type {string} in the Canvas tab picker", async (text: string) => {
    await poll(tabPickerInput).not.toBeNull()
    await page.elementLocator(tabPickerInput()!).fill(text)
  })

  step("I select the Canvas Tab {string}", async (label: string) => {
    await poll(() =>
      Array.from(
        canvasTabs()?.querySelectorAll<HTMLButtonElement>("[role=tab]") ?? []
      ).find((el) => el.textContent?.trim() === label)
    ).not.toBeUndefined()
    const tab = Array.from(
      canvasTabs()?.querySelectorAll<HTMLButtonElement>("[role=tab]") ?? []
    ).find((el) => el.textContent?.trim() === label)!
    await page.elementLocator(tab).click()
  })

  step("I close the Canvas Tab {string}", async (label: string) => {
    const btn = canvasTabs()?.querySelector<HTMLButtonElement>(
      `button[aria-label="Close ${label}"]`
    )
    expect(btn).not.toBeNull()
    await page.elementLocator(btn!).click()
  })

  step("I open a Tab from the Canvas empty state", async () => {
    const btn = document.querySelector<HTMLButtonElement>(
      "[data-slot=workbench-tabs-empty] button"
    )
    expect(btn).not.toBeNull()
    await page.elementLocator(btn!).click()
  })

  step("the Workbench reloads", async () => {
    await world().workbench.reload(world().client)
    await poll(() =>
      document.querySelector("[data-document=session][data-status]")
    ).not.toBeNull()
  })

  step("I maximize the Canvas", async () => {
    const btn = canvasTabs()?.querySelector<HTMLButtonElement>(
      "button[aria-label='Maximize']"
    )
    expect(btn).not.toBeNull()
    await page.elementLocator(btn!).click()
  })

  // ---- Then ----------------------------------------------------------------

  step("the Canvas is hidden", async () => {
    await poll(isCanvasShown).toBe(false)
  })

  step("the Canvas is shown", async () => {
    await poll(isCanvasShown).toBe(true)
  })

  step("the Canvas toggle is not shown", async () => {
    await poll(canvasToggle).toBeNull()
  })

  step("the Canvas does not offer a {string} View", async (label: string) => {
    const toggle = canvasToggle()
    if (!toggle) return
    if (!isCanvasShown()) {
      await page.elementLocator(toggle).click()
      await poll(isCanvasShown).toBe(true)
    }
    await openPicker()
    const offered = [
      ...(tabPicker()?.querySelectorAll("[data-view]") ?? []),
    ].some((el) => el.textContent?.includes(label))
    expect(offered).toBe(false)
  })

  step("the Canvas has active Tab {string}", async (label: string) => {
    await poll(activeTabLabel).toBe(label)
  })

  /** How much of a Tab the strip shows, from 0 to 1. */
  const inView = (label: string) => {
    const strip = canvasTabs()!.querySelector("[role=tablist]")!
    const tab = [...strip.querySelectorAll("[data-slot=workbench-tab]")].find(
      (el) => el.textContent?.trim() === label
    )!
    const [port, box] = [strip, tab].map((el) => el.getBoundingClientRect())
    const shown =
      Math.min(port!.right, box!.right) - Math.max(port!.left, box!.left)
    return Math.max(0, shown) / box!.width
  }
  step("the Canvas shows the whole of the Tab {string}", (label: string) =>
    poll(() => inView(label)).toBeCloseTo(1)
  )
  const scrollBar = () =>
    canvasTabs()?.querySelector<HTMLElement>(
      "[data-slot=workbench-tabs-scrollbar]"
    ) ?? null
  step("the Canvas Tabs have no scroll bar", () => poll(scrollBar).toBeNull())
  step("the Canvas Tabs' scroll bar is at the end", () =>
    poll(() => {
      const bar = scrollBar()?.getBoundingClientRect()
      const thumb = scrollBar()?.firstElementChild?.getBoundingClientRect()
      return bar && thumb && Math.abs(bar.right - thumb.right) < 1
    }).toBe(true)
  )
  step("I drag the Canvas Tabs' scroll bar to the start", () =>
    userEvent.dragAndDrop(scrollBar()!.firstElementChild!, scrollBar()!, {
      sourcePosition: { x: 60, y: 6 },
      targetPosition: { x: 1, y: 6 },
      force: true,
    })
  )
  step(
    "the Canvas shows part of the Tabs {string} and {string}",
    (a: string, b: string) => {
      for (const label of [a, b]) {
        expect(inView(label)).toBeGreaterThan(0.1)
        expect(inView(label)).toBeLessThan(1)
      }
    }
  )

  step("the Canvas shows the {string} View", async (label: string) => {
    await poll(() =>
      document.querySelector(`[data-canvas-fixture="${label}"]`)
    ).not.toBeNull()
  })

  step("the Canvas tab picker is open", async () => {
    await poll(tabPicker).not.toBeNull()
  })

  step("the Canvas tab picker lists {string}", async (label: string) => {
    await poll(() =>
      Array.from(
        tabPicker()?.querySelectorAll<HTMLButtonElement>("[data-view]") ?? []
      ).some((el) => el.textContent?.includes(label))
    ).toBe(true)
  })

  step(
    "the Canvas tab picker does not list {string}",
    async (label: string) => {
      await poll(() =>
        Array.from(
          tabPicker()?.querySelectorAll<HTMLButtonElement>(
            "[data-view], [data-open-view]"
          ) ?? []
        ).some((el) => el.textContent?.includes(label))
      ).toBe(false)
    }
  )

  step("the Canvas shows the empty state", async () => {
    await poll(() =>
      document.querySelector("[data-slot=workbench-tabs-empty]")
    ).not.toBeNull()
  })

  step("the Canvas is maximized", async () => {
    await poll(() =>
      document.querySelector("[data-maximized='right']")
    ).not.toBeNull()
  })

  step("the Canvas is not maximized", async () => {
    await poll(() =>
      document.querySelector("[data-maximized='right']")
    ).toBeNull()
  })
}
