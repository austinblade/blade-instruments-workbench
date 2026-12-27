import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import {
  artboard,
  board,
  boardWith,
  current,
  designs,
  drag,
  frame,
  inBoard,
  label,
  memo,
  select,
  showing,
} from "../design-board-view"
import type { Steps } from "../features"
import { world } from "../world"
import { pageSteps } from "./design-board-page"
import {
  historySteps,
  libraryAndMenuSteps,
  openDesignCard,
} from "./design-board-library"
import { start } from "./extensions"

/*
 * Steps for Design on the board (features/extensions/design-board.feature),
 * at the `@web` Seam. Its "a Session in … with the … Extension Enabled",
 * "the Canvas is open on the … Tab", "I press …" and "I open …" are the
 * Viewer's, the Skills', and the Tool Calls' (which opens a library card).
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 5000 })
const folderField = () => page.getByRole("textbox", { name: "Design folder" })

const settingsSteps: Steps = (step) => {
  step(
    "the Settings for {string} with the {string} Extension Enabled",
    async (path: string, id: string) => {
      await start(path, id, true)
      await page.getByRole("button", { name: "Settings", exact: true }).click()
      await page
        .getByRole("button", { name: "Extensions", exact: true })
        .click()
    }
  )
  step(
    [
      "the Design Folder shows {string}",
      "the Design Folder shows {string} again",
    ],
    async (folder: string) => {
      await expect.element(folderField()).toHaveValue(folder)
    }
  )
  step("I choose {string} as the Design Folder", async (folder: string) => {
    await folderField().fill(folder)
    await userEvent.keyboard("{Enter}")
  })
  step("I reset the Design Folder", () =>
    page.getByRole("button", { name: "Reset", exact: true }).click()
  )
}

const drawingSteps: Steps = (step) => {
  step(
    "the Agent creates Artboards {string} and {string}",
    (a: string, b: string) =>
      void designs().agentCreate(world().sessionId!, [{ name: a }, { name: b }])
  )
  step(
    "the board shows Artboards {string} and {string} in sandboxed frames",
    async (a: string, b: string) => {
      await showing([a, b])
      for (const name of [a, b]) {
        const sandbox = frame(name)!.getAttribute("sandbox")!.split(" ")
        expect(sandbox).toContain("allow-scripts")
        expect(sandbox).not.toContain("allow-same-origin")
        expect(frame(name)!.srcdoc).toContain(`<h1>${name}</h1>`)
      }
    }
  )
  step("the board is showing an Artboard {string}", (name: string) =>
    boardWith([{ name }])
  )
  step(
    "the board is showing Artboards {string} and {string}",
    (a: string, b: string) => boardWith([{ name: a }, { name: b }])
  )
  step(
    "the board is showing an Artboard {string} at {int} by {int}",
    (name: string, width: number, height: number) =>
      boardWith([{ name, width, height }])
  )
  step("the Agent updates {string}", (name: string) => {
    memo().frames = new Map(
      current().artboards.map((a) => [a.name, frame(a.name)!])
    )
    const { id } = artboard(name)
    designs().agentChange(world().sessionId!, `Updated ${name}`, [
      { op: "update", id, patch: { html: `<h1>${name}, again</h1>` } },
    ])
  })
  step(
    "the board shows the new html of {string} without reloading the others",
    async (name: string) => {
      await poll(() => frame(name)?.srcdoc).toContain(`<h1>${name}, again</h1>`)
      for (const [other, before] of memo().frames!)
        if (other !== name) expect(frame(other)).toBe(before)
    }
  )
  step(
    "the board is showing an Artboard {string} whose page throws {string}",
    (name: string, message: string) =>
      boardWith([
        {
          name,
          html: `<h1>${name}</h1><script>throw new Error(${JSON.stringify(message)})</script>`,
        },
      ])
  )
  step("{string} has one open Design Comment", (name: string) => {
    designs().agentChange(world().sessionId!, "Commented", [
      {
        op: "comment",
        comment: {
          id: "c1",
          artboard: artboard(name).id,
          x: 10,
          y: 10,
          text: "Tighter",
          at: 1,
        },
      },
    ])
  })
  step(
    "the label of {string} shows {int} error and {int} open Design Comment",
    async (name: string, errors: number, open: number) => {
      await poll(() =>
        label(name)?.querySelector("[data-errors]")?.getAttribute("data-errors")
      ).toBe(String(errors))
      await poll(() =>
        label(name)
          ?.querySelector("[data-open-comments]")
          ?.getAttribute("data-open-comments")
      ).toBe(String(open))
    }
  )
}

const movingSteps: Steps = (step) => {
  step("I drag {string} to a new place", async (name: string) => {
    const { x, y } = artboard(name)
    memo().was = { x, y }
    await select(name)
    drag(name, 160, 80)
    await poll(() => artboard(name).x).not.toBe(x)
    memo().moved = { x: artboard(name).x, y: artboard(name).y }
  })
  step("the Design keeps {string} at that place", async (name: string) => {
    const { was, moved } = memo()
    expect(moved).not.toEqual(was)
    expect({ x: artboard(name).x, y: artboard(name).y }).toEqual(moved)
  })
  step("{string} is back where it was", async (name: string) => {
    await poll(() => ({ x: artboard(name).x, y: artboard(name).y })).toEqual(
      memo().was
    )
  })
  step("{string} is at the new place again", async (name: string) => {
    await poll(() => ({ x: artboard(name).x, y: artboard(name).y })).toEqual(
      memo().moved
    )
  })
  step(
    "I select {string} and choose the {string} viewport",
    async (name: string, viewport: string) => {
      await select(name)
      await page
        .getByRole("group", { name: "Viewport" })
        .getByRole("button", { name: viewport, exact: true })
        .click()
    }
  )
  step(
    "the Design keeps {string} at {int} by {int}",
    async (name: string, width: number, height: number) => {
      await poll(() => [artboard(name).width, artboard(name).height]).toEqual([
        width,
        height,
      ])
    }
  )
  step("I remove {string} and confirm", async (name: string) => {
    await inBoard(`Remove ${name}`).click()
    await page
      .getByRole("alertdialog", { name: `Remove ${name}` })
      .getByRole("button", { name: "Remove", exact: true })
      .click()
  })
  step(
    "the board is showing an Artboard {string} with a Design Comment",
    async (name: string) => {
      await boardWith([{ name }])
      designs().agentChange(world().sessionId!, "Commented", [
        {
          op: "comment",
          comment: {
            id: "c1",
            artboard: artboard(name).id,
            x: 10,
            y: 10,
            text: "Note",
            at: 1,
          },
        },
      ])
    }
  )
  step(
    "the Design has no Artboard {string} and no Design Comments",
    async (name: string) => {
      await poll(() => current().artboards.map((a) => a.name)).not.toContain(
        name
      )
      expect(current().comments).toEqual([])
    }
  )
}

const presentingSteps: Steps = (step) => {
  step("I present the Design", () => inBoard("Present").click())
  step("{string} fills the window", async (name: string) => {
    const shown = page.getByRole("dialog", { name: `Presenting ${name}` })
    await expect.element(shown).toBeVisible()
    const box = shown.element().getBoundingClientRect()
    expect(box.width).toBe(window.innerWidth)
    expect(box.height).toBe(window.innerHeight)
  })
  step("I press the right arrow", () => userEvent.keyboard("{ArrowRight}"))
  step("the board is showing again", async () => {
    await poll(() => document.querySelector("[data-presenting]")).toBeNull()
    await expect.element(page.elementLocator(board()!)).toBeVisible()
  })
}

export const designBoardSteps: Steps = (step) => {
  for (const steps of [
    settingsSteps,
    drawingSteps,
    movingSteps,
    presentingSteps,
    libraryAndMenuSteps,
    historySteps,
    pageSteps,
  ])
    steps(step)
}

export { openDesignCard }
