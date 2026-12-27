import { readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"
import {
  EXTENSION,
  PROJECT,
  remembered,
  openSession,
  ask,
  call,
  succeeds,
  current,
  currentDesign,
  designNamed,
  artboard,
  withArtboard,
  nextTurn,
  designFile,
  files,
  chooseFolder,
  type Design,
  type Snapshot,
} from "./design-board-session.ts"

/*
 * Steps for features/extensions/design-board.feature at the `@host` Seam.
 * design-board-session.ts is how they reach the Design Board.
 */

export const designBoardSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session in {string} with the {string} Extension Enabled",
    async (path: string, id: string) => {
      world().project(path)
      await (await world().mine()).setExtensionEnabled(path, id, true)
      await openSession(path)
    }
  )
  step(
    "a Session whose Current Design has an Artboard {string} with html {string}",
    withArtboard
  )
  step(
    "a Session whose Current Design has an Artboard {string}",
    (name: string) => withArtboard(name)
  )
  step(
    "the Project {string} has Designs {string} and {string}",
    async (path: string, ...names: string[]) => {
      await openSession(path)
      for (const name of names) {
        await succeeds({ action: "new", name })
        await succeeds({
          action: "create",
          artboards: [{ name: `${name} home`, html: `<h1>${name}</h1>` }],
        })
      }
      // The Scenario's Session is another, with no Current Design yet.
      await openSession(path)
    }
  )
  step(
    "the Project {string} has chosen {string} as its Design Folder",
    async (path: string, folder: string) => {
      world().project(path)
      await chooseFolder(folder)
    }
  )
  step(
    "a Session in {string} whose Agent has changed a Design",
    async (path: string) => {
      await openSession(path)
      await succeeds({
        action: "create",
        artboards: [{ name: "Home", html: "x" }],
      })
    }
  )
  step(
    "the Current Design has an open Design Comment {string} on {string}",
    async (text: string, name: string) => {
      await withArtboard(name)
      const on = await artboard(name)
      const comment = { id: "c1", artboard: on.id, x: 10, y: 10, text, at: 1 }
      await ask("ops", {
        design: await current(),
        ops: [{ op: "comment", comment }],
      })
      remembered().comment = comment.id
    }
  )

  // ---- When ----------------------------------------------------------------

  step(
    "the Session's Agent calls {string} to create an Artboard {string} with html {string}",
    (_tool: string, name: string, html: string) =>
      succeeds({ action: "create", artboards: [{ name, html }] })
  )
  step(
    "the Session's Agent calls {string} to update {string} replacing {string} with {string}",
    async (_tool: string, name: string, oldText: string, newText: string) => {
      const { id, html } = await artboard(name)
      remembered().before = html
      await call({ action: "update", id, edits: [{ oldText, newText }] })
    }
  )
  step(
    "the Session's Agent calls {string} to remove {string}",
    async (_tool: string, name: string) =>
      succeeds({ action: "remove", id: (await artboard(name)).id })
  )
  step("the Session's Agent calls {string} to list Designs", () =>
    succeeds({ action: "designs" })
  )
  step(
    "the Session's Agent calls {string} to open {string}",
    async (_tool: string, name: string) => {
      const { id } = await designNamed(name)
      remembered().design = id
      await succeeds({ action: "open", id })
    }
  )
  step(
    "the Session's Agent calls {string} to duplicate it as {string} and open the copy",
    (_tool: string, name: string) =>
      succeeds({
        action: "duplicate",
        id: remembered().design,
        name,
        open: true,
      })
  )
  step(
    [
      "the Session's Agent creates a Design {string}",
      "a Session in {string} creates a Design {string}",
    ],
    async (...names: string[]) => {
      if (names.length > 1) await openSession(names[0])
      const name = names.at(-1)!
      await succeeds({ action: "create", artboards: [{ name, html: "x" }] })
      remembered().design = (await designNamed(name)).id
    }
  )
  step(
    "the Project {string} chooses {string} as its Design Folder",
    async (path: string, folder: string) => {
      world().project(path)
      try {
        await chooseFolder(folder)
      } catch (error) {
        remembered().refused = error
      }
    }
  )
  step(
    "the Agent adds {string} and updates {string} in one turn",
    async (added: string, updated: string) => {
      const { id } = await artboard(updated)
      await nextTurn()
      await succeeds({
        action: "create",
        artboards: [{ name: added, html: "+" }],
      })
      await succeeds({ action: "update", id, html: "<h1>Changed</h1>" })
      remembered().turn = [
        [updated, "<h1>Changed</h1>"],
        [added, "+"],
      ]
    }
  )
  step(
    "the Session's Agent creates an Artboard with a {string} Tweak with one option",
    (kind: string) =>
      call({
        action: "create",
        artboards: [
          {
            name: "Home",
            html: "x",
            tweaks: [{ key: "mode", kind, default: "a", options: ["a"] }],
          },
        ],
      })
  )
  step("the Session's Agent calls {string} to list Design Comments", () =>
    succeeds({ action: "comments" })
  )
  step(
    "the Session's Agent replies {string} to it and resolves it",
    (text: string) =>
      succeeds({
        action: "reply",
        id: remembered().comment,
        text,
        resolve: true,
      })
  )

  // ---- Then ----------------------------------------------------------------

  step(
    "the Project has a Design named {string} with one Artboard {string}",
    async (name: string, artboardName: string) => {
      const design = await designNamed(name)
      expect(design.artboards.map((a) => a.name)).toEqual([artboardName])
      remembered().design = design.id
    }
  )
  step("it is the Session's Current Design", async () => {
    expect(await current()).toBe(remembered().design)
  })
  step("{string} is the Session's Current Design", async (name: string) => {
    expect(await current()).toBe((await designNamed(name)).id)
  })
  step(
    "the Session emits a view opened event for {string}",
    (extensionId: string) => {
      expect(remembered().opened).toMatchObject({
        sessionId: world().session(),
        extensionId,
        viewId: "board",
        payload: { design: remembered().design },
      })
    }
  )
  step(
    "reading {string} returns {string}",
    async (name: string, html: string) => {
      const result = await succeeds({
        action: "read",
        id: (await artboard(name)).id,
      })
      expect(result.text).toBe(html)
    }
  )
  step("the Current Design has no Artboards", async () => {
    expect((await currentDesign()).artboards).toEqual([])
  })
  step(
    "the tool call fails saying the text occurs {int} times",
    (n: number) => {
      expect(remembered().result).toMatchObject({ isError: true })
      expect(remembered().result?.text).toContain(`occurs ${n} times`)
    }
  )
  step("the Artboard {string} is unchanged", async (name: string) => {
    expect((await artboard(name)).html).toBe(remembered().before)
  })
  step("it sees {string} and {string}", (...names: string[]) => {
    for (const name of names)
      expect(remembered().result?.text).toContain(`"${name}"`)
  })
  step(
    "the Project has a Design {string} with the same Artboards",
    async (name: string) => {
      const strip = (d: Design) =>
        d.artboards.map(({ name, html }) => ({ name, html }))
      const copy = await designNamed(name)
      const original = await ask<Snapshot>("read", {
        design: remembered().design,
      })
      expect(copy.artboards.length).toBeGreaterThan(0)
      expect(strip(copy)).toEqual(strip(original.record))
    }
  )
  step("{string} holds that Design's file", async (folder: string) => {
    const file = await designFile()
    expect(file.startsWith(join(world().path(folder), "/"))).toBe(true)
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({
      id: remembered().design,
    })
  })
  step(
    [
      "nothing about the Design's history is written inside the Project",
      "the Project's Design Folder holds only the Design's file",
    ],
    async () => {
      const file = await designFile()
      expect(files(world().path(PROJECT))).toEqual([
        relative(world().path(PROJECT), file),
      ])
    }
  )
  step("the choice is refused", () => {
    expect(remembered().refused).toBeInstanceOf(Error)
  })
  step(
    "undoing once removes {string} and restores {string}",
    async (removed: string, restored: string) => {
      const { record } = await ask<Snapshot>("undo", {
        design: await current(),
      })
      expect(record.artboards.map((a) => a.name)).toEqual([restored])
      expect(record.artboards[0]!.html).toBe(`<h1>${restored}</h1>`)
      expect(record.artboards.map((a) => a.name)).not.toContain(removed)
    }
  )
  step("redoing brings both back", async () => {
    const { record } = await ask<Snapshot>("redo", { design: await current() })
    expect(record.artboards.map((a) => [a.name, a.html])).toEqual(
      remembered().turn
    )
  })
  step("the Design History is under the Host's State Dir", () => {
    const history = join(world().stateDir, "extensions", EXTENSION, "history")
    expect(files(history)).toHaveLength(1)
  })
  step("the tool call fails saying a choice needs two options", () => {
    expect(remembered().result).toMatchObject({ isError: true })
    expect(remembered().result?.text).toContain("needs two options")
  })
  step("it sees {string} with its id", (text: string) => {
    expect(remembered().result?.text).toContain(
      `${remembered().comment} [open]`
    )
    expect(remembered().result?.text).toContain(text)
  })
  step(
    "the Design Comment's thread ends with the Agent's {string}",
    async (text: string) => {
      const comment = (await currentDesign()).comments[0]!
      expect(comment.replies.at(-1)).toMatchObject({ author: "agent", text })
    }
  )
  step("the Design Comment is resolved", async () => {
    expect((await currentDesign()).comments[0]).toMatchObject({
      resolved: true,
    })
  })
}
