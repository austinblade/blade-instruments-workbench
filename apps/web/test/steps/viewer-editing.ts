import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"
import { start } from "./extensions"

/*
 * Steps for a Markdown Preview's editing controls (View documents), at the
 * `@web` Seam. A step writes a line break in a document as `\n`.
 */

const lines = (text: string) => text.replaceAll("\\n", "\n")

const viewer = () =>
  [...document.querySelectorAll<HTMLElement>("[data-viewer]")].find((el) =>
    el.checkVisibility()
  )
const preview = () => viewer()?.querySelector("[data-viewer-markdown]")
const control = (name: string) =>
  page
    .getByRole("toolbar", { name: "Formatting" })
    .getByRole("button", { name, exact: true })

/** Select `text` where the Preview draws it, as a drag over it does. */
async function select(text: string) {
  const find = () => {
    const walker = document.createTreeWalker(preview()!, NodeFilter.SHOW_TEXT)
    while (walker.nextNode())
      if (walker.currentNode.textContent === text) return walker.currentNode
    return undefined
  }
  await expect.poll(find).toBeDefined()
  const node = find()!
  await userEvent.click(node.parentElement!)
  const range = document.createRange()
  range.selectNodeContents(node)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(range)
  // The editor hears of a selection from the browser, a moment later.
  await new Promise((heard) => setTimeout(heard, 50))
}

async function choose(menu: string, item: string) {
  await control(menu).click()
  await page.getByRole("menuitemradio", { name: item, exact: true }).click()
}

async function savedAs(path: string, text: string) {
  const { client, sessionId } = world()
  await expect
    .poll(
      async () => {
        const read = client.extensionRequest(sessionId!, "viewer", "read", {
          path,
        })
        return ((await read) as { content: string }).content
      },
      { timeout: 3000 }
    )
    .toBe(lines(text))
}

export const viewerEditingSteps: Steps = (step) => {
  step(
    "a Session in {string} with {string} open in the Viewer as {string}",
    async (project: string, path: string, text: string) => {
      await start(project, "viewer", true)
      const w = world()
      w.host.extensions.open(w.sessionId!, path, lines(text))
      await expect
        .poll(() => viewer()?.getAttribute("data-viewer-doc"))
        .toBe(path)
    }
  )
  step("I select {string} in the Preview", select)
  step(
    ["I use the {string} control", "I use the {string} control again"],
    (name: string) => control(name).click()
  )
  step("I choose {string} from the Heading control", (level: string) =>
    choose("Heading", level)
  )
  step("I choose {string} from the More control", (name: string) =>
    choose("More", name)
  )
  step("I link it to {string}", async (href: string) => {
    await control("Link").click()
    await page.getByRole("textbox", { name: "Link to" }).fill(href)
    await userEvent.keyboard("{Enter}")
  })
  step("I type {string}", (text: string) => userEvent.keyboard(text))
  step("I tick {string} in the Preview", (task: string) =>
    page.getByRole("checkbox", { name: task, exact: true }).click()
  )
  step("the Canvas is too narrow for every control", () => {
    viewer()!.style.width = "280px"
  })
  step(
    ["{string} is saved as {string}", "{string} is saved as {string} again"],
    savedAs
  )
  step("the {string} control is lit", (name: string) =>
    expect.element(control(name)).toHaveAttribute("aria-pressed", "true")
  )
  step("the {string} control is not lit", (name: string) =>
    expect.element(control(name)).toHaveAttribute("aria-pressed", "false")
  )
  step("the {string} control is dimmed", (name: string) =>
    expect.element(control(name)).toBeDisabled()
  )
  step("the {string} control is not dimmed", (name: string) =>
    expect.element(control(name)).toBeEnabled()
  )
  step(
    "the Preview shows {string} ticked and {string} not ticked",
    async (done: string, open: string) => {
      const box = (name: string) =>
        page.getByRole("checkbox", { name, exact: true })
      await expect.element(box(done)).toBeChecked()
      await expect.element(box(open)).not.toBeChecked()
    }
  )
  const controls = () => viewer()?.querySelector("[role=toolbar]") ?? null
  step("the Viewer has editing controls", () =>
    expect.poll(controls).not.toBeNull()
  )
  step(
    [
      "the Viewer has no editing controls",
      "neither does the HTML Preview have editing controls",
    ],
    () => expect.poll(controls).toBeNull()
  )
}
