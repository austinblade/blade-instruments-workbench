import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

const poll = expect.poll

const ACTIVE_TAB = "[data-terminal-tab] [role=tab][aria-selected='true']"

function tabButtons(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>("[data-terminal-tab] [role=tab]"),
  ]
}

async function focusAndPress(tab: HTMLElement, keys: string) {
  tab.focus()
  await poll(() => document.activeElement).toBe(tab)
  await userEvent.keyboard(keys)
}

async function clickEl(el: Element) {
  await page.elementLocator(el).click()
}

function visibleScreen(): HTMLElement | null {
  const screens = [
    ...document.querySelectorAll<HTMLElement>("[data-terminal-screen]"),
  ]
  return screens.find((el) => !el.classList.contains("hidden")) ?? null
}

function visibleScreenText(): string {
  const screen = visibleScreen()
  if (!screen) return ""
  const rows = screen.querySelector(".xterm-rows")
  return (rows ?? screen).textContent ?? ""
}

async function openSession(project: string) {
  const { host, client, workbench } = world()
  const id = host.openSession(project)
  await workbench.start(client, `/sessions/${id}`)
  await poll(() => workbench.sessionOpen).toBe(true)
  return id
}

async function openSessionAndTerminalTab(project: string) {
  await openSession(project)
  const toggleSel =
    "button[aria-label='Show the Canvas'], button[aria-label='Hide the Canvas']"
  await poll(() => document.querySelector(toggleSel)).not.toBeNull()
  const show = document.querySelector("button[aria-label='Show the Canvas']")
  if (show) await clickEl(show)

  const addSel =
    "[data-slot=workbench-tabs][data-side=right] button[aria-label='Open a view']"
  await poll(() => document.querySelector(addSel)).not.toBeNull()
  await clickEl(document.querySelector(addSel)!)

  const findOpt = () =>
    [
      ...document.querySelectorAll(
        "[data-slot=workbench-tab-picker] :is([data-view], [data-open-view])"
      ),
    ].find((el) => el.textContent?.includes("Terminal"))
  await poll(findOpt).not.toBeUndefined()
  await clickEl(findOpt()!)

  await poll(() => visibleScreen()).not.toBeNull()
  await poll(() => world().host.terminals.all().length).toBeGreaterThan(0)
}

export const terminalSteps: Steps = (step) => {
  step(
    "a Session in {string} with the Terminal Tab open",
    async (project: string) => {
      await openSessionAndTerminalTab(project)
    }
  )

  step(
    "a Session in {string} whose shell exits with code {int} before its Terminal is shown",
    async (project: string, code: number) => {
      world().host.terminals.exitBeforeAttach(code)
      await openSessionAndTerminalTab(project)
    }
  )

  step(
    "a Session in {string} with two Terminals open",
    async (project: string) => {
      await openSessionAndTerminalTab(project)
      const addBtn = document.querySelector("button[aria-label='New Terminal']")
      expect(addBtn).not.toBeNull()
      await clickEl(addBtn!)
      await poll(
        () => document.querySelectorAll("[data-terminal-tab]").length
      ).toBe(2)
    }
  )

  step(
    "a Session in {string} with the Canvas closed",
    async (project: string) => {
      await openSession(project)
      const hide = document.querySelector(
        "button[aria-label='Hide the Canvas']"
      )
      if (hide) await clickEl(hide)
      await poll(() =>
        document.querySelector("button[aria-label='Show the Canvas']")
      ).not.toBeNull()
    }
  )

  step("the Terminal prints {string}", async (text: string) => {
    await poll(() => visibleScreen()).not.toBeNull()
    const id = visibleScreen()!.dataset.terminalScreen!
    world().host.terminals.print(id, `${text}\r\n`)
  })

  step("the first Terminal printed {string}", async (text: string) => {
    await poll(() => world().host.terminals.byIndex(0)).toBeDefined()
    const first = world().host.terminals.byIndex(0)!
    world().host.terminals.print(first.id, `${text}\r\n`)
    await poll(() => visibleScreenText()).toContain(text)
  })

  step("I open another Terminal", async () => {
    const before = document.querySelectorAll("[data-terminal-tab]").length
    const addBtn = document.querySelector("button[aria-label='New Terminal']")
    expect(addBtn).not.toBeNull()
    await clickEl(addBtn!)
    await poll(
      () => document.querySelectorAll("[data-terminal-tab]").length
    ).toBe(before + 1)
    await poll(() => visibleScreen()).not.toBeNull()
  })

  step("the second Terminal prints {string}", async (text: string) => {
    await poll(() => world().host.terminals.byIndex(1)).toBeDefined()
    const second = world().host.terminals.byIndex(1)!
    world().host.terminals.print(second.id, `${text}\r\n`)
  })

  step("I switch to the first Terminal", async () => {
    const tabs = tabButtons()
    expect(tabs.length).toBeGreaterThan(0)
    await clickEl(tabs[0]!)
  })

  step("the Terminal shows {string}", async (expected: string) => {
    await poll(() => visibleScreenText()).toContain(expected)
  })

  step("I close the active Terminal", async () => {
    const activeTab = document
      .querySelector(ACTIVE_TAB)
      ?.closest("[data-terminal-tab]")
    expect(activeTab).toBeTruthy()
    const closeBtn = activeTab!.querySelector("button[aria-label^='Close ']")
    expect(closeBtn).not.toBeNull()
    await clickEl(closeBtn!)
  })

  step("{int} Terminal remains open", async (count: number) => {
    await poll(
      () => document.querySelectorAll("[data-terminal-tab]").length
    ).toBe(count)
  })

  step("the active Terminal exits with code {int}", async (code: number) => {
    await poll(() => visibleScreen()).not.toBeNull()
    const id = visibleScreen()!.dataset.terminalScreen!
    world().host.terminals.exit(id, code)
    await poll(() => visibleScreen()?.dataset.terminalStatus).toBe("exited")
  })

  step("I restart the exited Terminal", async () => {
    const restartBtn = document.querySelector(
      "button[aria-label='Restart Terminal']"
    )
    expect(restartBtn).not.toBeNull()
    await clickEl(restartBtn!)
  })

  step("the Terminal is running again", async () => {
    await poll(() => visibleScreen()?.dataset.terminalStatus).toBe("running")
  })

  step("I press Option+Backquote", async () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "`",
        code: "Backquote",
        altKey: true,
        bubbles: true,
        cancelable: true,
      })
    )
  })

  step("the Canvas is open on the {string} Tab", async (label: string) => {
    await poll(
      () =>
        document.querySelector(
          "[data-slot=workbench-tabs][data-side=right] [data-slot=workbench-tab][data-state=active]"
        )?.textContent ?? ""
    ).toContain(label)
  })

  step("I rename the active Terminal to {string}", async (name: string) => {
    const activeLabel = document.querySelector(ACTIVE_TAB)
    expect(activeLabel).not.toBeNull()
    await page.elementLocator(activeLabel!).dblClick()
    const input = document.querySelector<HTMLInputElement>(
      "input[aria-label='Rename Terminal']"
    )
    expect(input).not.toBeNull()
    await page.elementLocator(input!).fill(name)
    input!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  })

  step("the Terminal tab is named {string}", async (name: string) => {
    await poll(
      () => document.querySelector(ACTIVE_TAB)?.textContent ?? ""
    ).toContain(name)
  })

  step("I focus the active Terminal tab and press F2", async () => {
    const tab = document.querySelector<HTMLElement>(ACTIVE_TAB)
    expect(tab).not.toBeNull()
    await focusAndPress(tab!, "{F2}")
  })

  step("I type {string} and press Enter", async (name: string) => {
    const input = document.querySelector<HTMLInputElement>(
      "input[aria-label='Rename Terminal']"
    )
    expect(input).not.toBeNull()
    await poll(() => document.activeElement).toBe(input)
    await userEvent.keyboard(`${name}{Enter}`)
  })

  let draggedSecondId = ""
  step(
    "I focus the second Terminal tab and press Option+Shift+Left",
    async () => {
      const second = tabButtons()[1]
      expect(second).toBeDefined()
      draggedSecondId = second!.closest<HTMLElement>("[data-terminal-tab]")!
        .dataset.terminalTab!
      await focusAndPress(second!, "{Alt>}{Shift>}{ArrowLeft}{/Shift}{/Alt}")
      await poll(() => tabButtons()[0]).toBe(document.activeElement)
    }
  )

  step("I drag the second Terminal tab before the first", async () => {
    const tabs = [
      ...document.querySelectorAll<HTMLElement>("[data-terminal-tab]"),
    ]
    expect(tabs.length).toBeGreaterThanOrEqual(2)
    const first = tabs[0]!
    const second = tabs[1]!
    draggedSecondId = second.dataset.terminalTab!
    const dataTransfer = new DataTransfer()
    second.dispatchEvent(
      new DragEvent("dragstart", {
        bubbles: true,
        cancelable: true,
        dataTransfer,
      })
    )
    first.dispatchEvent(
      new DragEvent("dragover", {
        bubbles: true,
        cancelable: true,
        dataTransfer,
      })
    )
    first.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer })
    )
    second.dispatchEvent(
      new DragEvent("dragend", {
        bubbles: true,
        cancelable: true,
        dataTransfer,
      })
    )
  })

  step("the second Terminal is first in the tab strip", async () => {
    await poll(
      () =>
        document.querySelector<HTMLElement>("[data-terminal-tab]")?.dataset
          .terminalTab
    ).toBe(draggedSecondId)
  })
}
