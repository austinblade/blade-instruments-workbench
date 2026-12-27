import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import {
  artboard,
  board,
  boardWith,
  click,
  current,
  designs,
  inBoard,
  showing,
} from "../design-board-view"
import type { Steps } from "../features"
import { world } from "../world"
import { start } from "./extensions"
import { openCanvasTab } from "./source-control"

/*
 * Design on the board: the library, the Design's name menu, and the
 * Design History (design-board.ts has the rest).
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 5000 })
const project = () => world().host.folders.resolve("~/dev/tally")

/** A library card's button, if the library shows `name`. */
export const libraryCard = (name: string) =>
  document.querySelector<HTMLElement>(
    `[data-design-card="${CSS.escape(name)}"] button`
  )

export const libraryAndMenuSteps: Steps = (step) => {
  step(
    "the Project {string} has Designs {string} and {string}",
    (path: string, a: string, b: string) => {
      const resolved = world().host.folders.resolve(path)
      for (const name of [a, b])
        designs().seed(resolved, name, [{ name: `${name} home` }])
    }
  )
  step("a Session in {string} with no Current Design", (path: string) =>
    start(path, "design-board", true)
  )
  step("I open the {string} Tab", openCanvasTab)
  step(
    "I see {string} and {string} in the library",
    async (a: string, b: string) => {
      await poll(() => libraryCard(a)).not.toBeNull()
      await poll(() => libraryCard(b)).not.toBeNull()
    }
  )
  step("{string} is the Session's Current Design", async (name: string) => {
    await poll(() => current().name).toBe(name)
    await poll(() =>
      document
        .querySelector("[data-design-name]")
        ?.getAttribute("data-design-name")
    ).toBe(name)
  })
  step("the board is showing the Design {string}", async (name: string) => {
    designs().seed(project(), "Onboarding", [{ name: "Welcome" }])
    await boardWith([{ name: "Home" }])
    designs().agentChange(world().sessionId!, "Renamed", [
      { op: "rename", name },
    ])
    await poll(() =>
      document
        .querySelector("[data-design-name]")
        ?.getAttribute("data-design-name")
    ).toBe(name)
  })
  step("I rename it {string} from its name menu", async (name: string) => {
    await click(document.querySelector("[data-design-name]")!)
    await page.getByRole("menuitem", { name: "Rename" }).click()
    await page.getByRole("textbox", { name: "Design name" }).fill(name)
    await userEvent.keyboard("{Enter}")
  })
  step("the Design is named {string}", async (name: string) => {
    await poll(() => current().name).toBe(name)
  })
  step("I choose {string} and {string}", async (a: string, b: string) => {
    await click(document.querySelector("[data-design-name]")!)
    await page.getByRole("menuitem", { name: a, exact: true }).click()
    await page.getByRole("menuitem", { name: b, exact: true }).click()
  })
}

export const historySteps: Steps = (step) => {
  step(
    "a Design with the steps {string}, {string} and {string}",
    async (...steps: string[]) => {
      await boardWith([])
      for (const summary of steps) {
        const [verb, name] = summary.split(" ") as [string, string]
        const ops =
          verb === "Add"
            ? [
                {
                  op: "add",
                  artboard: {
                    id: name.toLowerCase(),
                    name,
                    html: `<h1>${name}</h1>`,
                  },
                },
              ]
            : [{ op: "remove", id: artboard(name).id }]
        designs().agentChange(world().sessionId!, summary, ops)
      }
      await showing(["About"])
    }
  )
  step(
    "I open the Design History and choose {string}",
    async (summary: string) => {
      await inBoard("History").click()
      await poll(() =>
        document.querySelector(`[data-step="${summary}"]`)
      ).not.toBeNull()
      await click(document.querySelector(`[data-step="${summary}"]`)!)
      await poll(() => board()?.dataset.viewing).toBe(summary)
    }
  )
  step(
    "the board shows {string} and {string} and cannot be changed",
    async (a: string, b: string) => {
      await showing([a, b])
      await expect
        .element(page.getByRole("status", { name: "Viewing a past state" }))
        .toBeVisible()
      await expect.element(inBoard("Undo")).toBeDisabled()
      await expect.element(inBoard("Select")).toBeDisabled()
      expect(document.querySelector(`[aria-label="Remove ${a}"]`)).toBeNull()
    }
  )
  step("I restore it", () => inBoard("Restore").click())
  step("the Design has {string} and {string}", async (a: string, b: string) => {
    await poll(() =>
      current()
        .artboards.map((x) => x.name)
        .sort()
    ).toEqual([a, b].sort())
  })
}

/** Open a library card, for the Tool Calls' "I open {string}"; false if none. */
export async function openDesignCard(name: string) {
  const card = libraryCard(name)
  if (!card) return false
  await click(card)
  return true
}
