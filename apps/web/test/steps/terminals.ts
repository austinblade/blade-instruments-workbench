import { expect } from "vitest"
import { page } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

const poll = expect.poll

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
    const tabs = document.querySelectorAll("[data-terminal-tab] > button")
    expect(tabs.length).toBeGreaterThan(0)
    await clickEl(tabs[0]!)
  })

  step("the Terminal shows {string}", async (expected: string) => {
    await poll(() => visibleScreenText()).toContain(expected)
  })

  step("I close the active Terminal", async () => {
    const activeTab = document.querySelector(
      "[data-terminal-tab][aria-selected='true']"
    )
    expect(activeTab).not.toBeNull()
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
    const activeLabel = document.querySelector(
      "[data-terminal-tab][aria-selected='true'] > button"
    )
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
      () =>
        document.querySelector("[data-terminal-tab][aria-selected='true']")
          ?.textContent ?? ""
    ).toContain(name)
  })

  let draggedSecondId = ""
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
