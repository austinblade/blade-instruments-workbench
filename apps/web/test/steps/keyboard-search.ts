import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for Keyboard and search (`⌘K` Search palette, global shortcuts,
 * Back and Forward history), at the `@web` Seam.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

const palette = () =>
  document.querySelector<HTMLElement>("[data-search-palette]")

const paletteInput = () =>
  palette()?.querySelector<HTMLInputElement>("input[aria-label='Search']")

const paletteOptions = () =>
  Array.from(palette()?.querySelectorAll<HTMLElement>("[role=option]") ?? [])

const openSessionName = () => {
  const match = /^\/sessions\/([^/]+)$/.exec(world().workbench.pathname)
  const id = match ? decodeURIComponent(match[1]!) : undefined
  return id ? world().host.summary(id)?.name : undefined
}

const CODES: Record<string, string> = {
  k: "KeyK",
  n: "KeyN",
  b: "KeyB",
  ",": "Comma",
  "[": "BracketLeft",
  "]": "BracketRight",
}

const pressShortcut = (key: string) => {
  const target = (document.activeElement as HTMLElement | null) ?? window
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      code: CODES[key] ?? "",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    })
  )
}

const ensureMounted = async () => {
  if (!world().workbench.started) {
    await world().workbench.start(world().client, "/")
    await poll(() => document.querySelector("[data-rail]") !== null).toBe(true)
  }
}

/** A Rail link or button that reads `name`: a Session's link says its Status too. */
const named = (el: HTMLElement, name: string) =>
  (el.dataset.sessionName ?? el.textContent?.trim()) === name

export const keyboardSearchSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session {string} in {string} is open",
    async (name: string, path: string) => {
      const id = world().host.namedSession(path, name)
      world().sessionId = id
      await world().workbench.start(world().client, `/sessions/${id}`)
      await poll(() =>
        document.querySelector("[data-document=session][data-status]")
      ).not.toBeNull()
    }
  )

  step(
    "an archived Session {string} in {string}",
    (name: string, path: string) => {
      const id = world().host.namedSession(path, name)
      world().host.archive(id)
    }
  )

  step("the Composer is focused", async () => {
    const box = document.querySelector<HTMLTextAreaElement>(
      "textarea[aria-label=Prompt]"
    )
    expect(box).not.toBeNull()
    box!.focus()
    await poll(() => document.activeElement === box).toBe(true)
  })

  // ---- When ----------------------------------------------------------------

  step("I press Cmd+K", async () => {
    await ensureMounted()
    pressShortcut("k")
  })

  step(["I press Cmd+,", "I press Cmd+, again"], async () => {
    await ensureMounted()
    pressShortcut(",")
  })

  step("I press Cmd+N", async () => {
    await ensureMounted()
    pressShortcut("n")
  })

  step(["I press Cmd+B", "I press Cmd+B again"], async () => {
    await ensureMounted()
    pressShortcut("b")
  })

  step("I press Cmd+[", async () => {
    await ensureMounted()
    pressShortcut("[")
  })

  step("I press Cmd+]", async () => {
    await ensureMounted()
    pressShortcut("]")
  })

  step("I click the Search button in the Rail", async () => {
    await ensureMounted()
    const btn = document.querySelector<HTMLButtonElement>(
      "button[aria-label='Search']"
    )
    expect(btn).not.toBeNull()
    await page.elementLocator(btn!).click()
  })

  step("I type {string} in the Search palette", async (text: string) => {
    await poll(() => paletteInput()).not.toBeNull()
    const input = paletteInput()!
    await page.elementLocator(input).fill(text)
  })

  step("I press Enter in the Search palette", async () => {
    await poll(() => paletteInput()).not.toBeNull()
    paletteInput()!.focus()
    await userEvent.keyboard("{Enter}")
  })

  step("I press ArrowDown in the Search palette", async () => {
    await poll(() => paletteInput()).not.toBeNull()
    paletteInput()!.focus()
    await userEvent.keyboard("{ArrowDown}")
  })

  step("I press ArrowUp in the Search palette", async () => {
    await poll(() => paletteInput()).not.toBeNull()
    paletteInput()!.focus()
    await userEvent.keyboard("{ArrowUp}")
  })

  step("I press Escape in the Search palette", async () => {
    await poll(() => paletteInput()).not.toBeNull()
    paletteInput()!.focus()
    await userEvent.keyboard("{Escape}")
  })

  step(
    "I choose the Project {string} in the Search palette",
    async (name: string) => {
      await poll(() =>
        paletteOptions().find(
          (el) =>
            el.dataset.searchKind === "Project" &&
            el.textContent?.includes(name)
        )
      ).not.toBeUndefined()
      const option = paletteOptions().find(
        (el) =>
          el.dataset.searchKind === "Project" && el.textContent?.includes(name)
      )!
      await page.elementLocator(option).click()
    }
  )

  step("I open {string} from the Rail", async (name: string) => {
    await ensureMounted()
    await poll(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          "[data-rail] a, [data-rail] button"
        )
      ).find((el) => named(el, name))
    ).not.toBeUndefined()
    const link = Array.from(
      document.querySelectorAll<HTMLElement>(
        "[data-rail] a, [data-rail] button"
      )
    ).find((el) => named(el, name))!
    await page.elementLocator(link).click()
    await poll(openSessionName).toBe(name)
  })

  step("I click Back in the Rail", async () => {
    const btn = document.querySelector<HTMLButtonElement>(
      "button[aria-label='Back']"
    )
    expect(btn).not.toBeNull()
    await page.elementLocator(btn!).click()
  })

  step("I click Forward in the Rail", async () => {
    const btn = document.querySelector<HTMLButtonElement>(
      "button[aria-label='Forward']"
    )
    expect(btn).not.toBeNull()
    await page.elementLocator(btn!).click()
  })

  // ---- Then ----------------------------------------------------------------

  step("the Search palette is open", async () => {
    await poll(() => palette()).not.toBeNull()
  })

  step("the Search palette is closed", async () => {
    await poll(() => palette()).toBeNull()
  })

  step("the Search palette lists {string}", async (text: string) => {
    await poll(() =>
      paletteOptions().some((el) => el.textContent?.includes(text))
    ).toBe(true)
  })

  step(
    "the Search palette lists {string} as {string}",
    async (text: string, kind: string) => {
      await poll(() =>
        paletteOptions().some(
          (el) =>
            el.textContent?.includes(text) && el.textContent?.includes(kind)
        )
      ).toBe(true)
    }
  )

  step(
    "the Search palette says no matches for {string}",
    async (query: string) => {
      await poll(() => palette()?.textContent ?? "").toContain(
        `No matches for “${query}”`
      )
    }
  )

  step("the open Session is {string}", async (name: string) => {
    await poll(openSessionName).toBe(name)
  })

  step("the New Session front door is open", async () => {
    await poll(() =>
      document.querySelector("[data-document=front-door]")
    ).not.toBeNull()
  })

  step(
    "the New Session front door is open for {string}",
    async (path: string) => {
      await poll(() =>
        document.querySelector("[data-document=front-door]")
      ).not.toBeNull()
      const folder = path.split("/").pop() ?? path
      await poll(
        () => document.querySelector("[data-project-chip]")?.textContent ?? ""
      ).toContain(folder)
    }
  )

  step("Settings is open", async () => {
    await poll(() =>
      document.querySelector("[role=dialog][data-settings]")
    ).not.toBeNull()
  })

  step("Settings is closed", async () => {
    await poll(() =>
      document.querySelector("[role=dialog][data-settings]")
    ).toBeNull()
  })

  step("the Rail is hidden", async () => {
    await poll(() =>
      document.querySelector("button[aria-label='Show the Rail']")
    ).not.toBeNull()
  })

  step("the Rail is shown", async () => {
    await poll(() =>
      document.querySelector("button[aria-label='Hide the Rail']")
    ).not.toBeNull()
  })

  step("Back in the Rail is disabled", async () => {
    await poll(
      () =>
        document.querySelector<HTMLButtonElement>("button[aria-label='Back']")
          ?.disabled
    ).toBe(true)
  })

  step("Back in the Rail is enabled", async () => {
    await poll(
      () =>
        document.querySelector<HTMLButtonElement>("button[aria-label='Back']")
          ?.disabled
    ).toBe(false)
  })

  step(
    [
      "Forward in the Rail is disabled",
      "Forward in the Rail is still disabled",
    ],
    async () => {
      await poll(
        () =>
          document.querySelector<HTMLButtonElement>(
            "button[aria-label='Forward']"
          )?.disabled
      ).toBe(true)
    }
  )
}
