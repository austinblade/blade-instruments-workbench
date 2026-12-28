import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import type {
  AgentToolCall,
  ExtensionHostContext,
  ExtensionRequestContext,
} from "@workbench/extension-api"

import type { DesignRecord } from "./design.ts"
import { KEPT_STEPS } from "./steps.ts"
import { createDesignBoardHost } from "./host.ts"
import type { DesignSnapshot, HistoryEntry } from "./protocol.ts"

let root: string
let project: string
let dataDir: string
let events: { sessionId: string; event: string; payload: unknown }[]
let views: { sessionId: string; viewId: string; payload: unknown }[]
let board: ReturnType<typeof createDesignBoardHost>
let settings: Record<string, string>

const host: ExtensionHostContext = {
  openView: (sessionId, viewId, payload) =>
    views.push({ sessionId, viewId, payload }),
  emit: (sessionId, event, payload) =>
    events.push({ sessionId, event, payload }),
  ask: async () => undefined,
  seesImages: async () => false,
  browse: () => Promise.reject(new Error("No Browser here")),
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), "design-board-")))
  project = path.join(root, "tally")
  dataDir = path.join(root, "state", "extensions", "design-board")
  mkdirSync(project, { recursive: true })
  mkdirSync(dataDir, { recursive: true })
  events = []
  views = []
  settings = { folder: ".agents/designs" }
  board = createDesignBoardHost()
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const place = (sessionId: string) => ({
  sessionId,
  project,
  projectPath: project,
  artifactsDir: path.join(root, "artifacts"),
  dataDir,
  settings,
})

async function tool(
  input: Record<string, unknown>,
  session = "s1",
  run = "r1"
) {
  const call: AgentToolCall = {
    ...place(session),
    runId: run,
    toolName: "design",
    input,
  }
  return board.callTool!(call, host, new AbortController().signal)
}

async function ask<T = unknown>(
  action: string,
  payload: unknown = {},
  session = "s1",
  clientId = "c1"
) {
  const ctx: ExtensionRequestContext = { ...place(session), clientId }
  return (await board.handleRequest!(action, payload, ctx, host)) as T
}

const html = (body: string) => `<!doctype html><body>${body}</body>`
const current = async (session = "s1") =>
  (await ask<{ current: string | null }>("state", {}, session)).current
const read = async (design: string) =>
  (await ask<DesignSnapshot>("read", { design })).record
const file = (design: string, folder = ".agents/designs") =>
  path.join(project, folder, `${design}.json`)

describe("the design tool", () => {
  it("makes a Design named for the first Artboard on the first create", async () => {
    const result = await tool({
      action: "create",
      artboards: [{ name: "Pricing", html: html("<h1>Pricing</h1>") }],
    })
    expect(result.isError).toBeUndefined()
    expect(await current()).toBe("pricing")
    const raw = readFileSync(file("pricing"), "utf8")
    expect(raw.endsWith("}\n")).toBe(true)
    expect(raw).toContain('\n  "name": "Pricing"')
    expect(views).toEqual([
      { sessionId: "s1", viewId: "board", payload: { design: "pricing" } },
    ])
    expect(events).toContainEqual({
      sessionId: "s1",
      event: "current_changed",
      payload: { design: "pricing" },
    })
    expect((await read("pricing")).artboards[0]!.id).toMatch(/^a[0-9a-f]{8}$/)
  })

  it("writes nothing when a create is refused", async () => {
    const result = await tool({
      action: "create",
      artboards: [
        {
          name: "Home",
          html: html(""),
          tweaks: [{ key: "k", kind: "choice", default: "a", options: ["a"] }],
        },
      ],
    })
    expect(result).toMatchObject({ isError: true })
    expect(result.text).toContain("needs two options")
    expect(await current()).toBeNull()
    expect(readdirSync(project)).toEqual([])
  })

  it("updates by find-and-replace, reads, and refuses an ambiguous edit", async () => {
    await tool({
      action: "create",
      artboards: [{ name: "Home", html: "<p>a</p><p>a</p>" }],
    })
    const { id } = (await read("home")).artboards[0]!
    const refused = await tool({
      action: "update",
      id,
      edits: [{ oldText: "a", newText: "b" }],
    })
    expect(refused).toMatchObject({ isError: true })
    expect(refused.text).toContain("occurs 2 times")
    await tool({
      action: "update",
      id,
      edits: [{ oldText: "<p>a</p><p>", newText: "<p>b</p><p>" }],
    })
    expect((await tool({ action: "read", id })).text).toBe("<p>b</p><p>a</p>")
  })

  it("lists, opens, starts and duplicates the Project's Designs", async () => {
    await tool({ action: "new", name: "Pricing" })
    await tool({ action: "new", name: "Pricing" })
    expect(await current()).toBe("pricing-2")
    const listed = (await tool({ action: "designs" })).text
    expect(listed).toContain('pricing "Pricing"')
    expect(listed).toContain('pricing-2 "Pricing" 0 Artboards')
    await tool({ action: "open", id: "pricing" })
    expect(await current()).toBe("pricing")
    await tool({ action: "duplicate", name: "Pricing v2", open: true })
    expect(await current()).toBe("pricing-v2")
    expect((await tool({ action: "open", id: "../x" })).isError).toBe(true)
  })

  it("replies to a Design Comment and resolves it", async () => {
    await tool({ action: "create", artboards: [{ name: "Home", html: "x" }] })
    const { id } = (await read("home")).artboards[0]!
    await ask("ops", {
      design: "home",
      ops: [
        {
          op: "comment",
          comment: {
            id: "c1",
            artboard: id,
            x: 1,
            y: 2,
            text: "Shorter",
            at: 1,
          },
        },
      ],
    })
    expect((await tool({ action: "comments" })).text).toContain(
      "c1 [open] Home: Shorter"
    )
    await tool({ action: "reply", id: "c1", text: "Done", resolve: true })
    const [comment] = (await read("home")).comments
    expect(comment).toMatchObject({ resolved: true })
    expect(comment!.replies.at(-1)).toMatchObject({
      author: "agent",
      text: "Done",
    })
  })
})

describe("the Design Folder", () => {
  it("is the one the Project chose", async () => {
    settings = { folder: "design/mocks" }
    await tool({ action: "new", name: "Pricing" })
    expect(readFileSync(file("pricing", "design/mocks"), "utf8")).toContain(
      "Pricing"
    )
  })

  it("is refused when a symlink takes it outside the Project", async () => {
    mkdirSync(path.join(root, "elsewhere"))
    symlinkSync(path.join(root, "elsewhere"), path.join(project, "out"))
    settings = { folder: "out/designs" }
    const result = await tool({ action: "new", name: "Pricing" })
    expect(result).toMatchObject({ isError: true })
    expect(result.text).toContain("outside the Project")
    expect(readdirSync(path.join(root, "elsewhere"))).toEqual([])
  })

  it("keeps the History in the data folder", async () => {
    await tool({ action: "create", artboards: [{ name: "Home", html: "x" }] })
    expect(readdirSync(path.join(project, ".agents/designs"))).toEqual([
      "home.json",
    ])
    expect(readdirSync(path.join(dataDir, "history"))).toHaveLength(1)
  })
})

describe("the Design History", () => {
  const home = async () => {
    await tool({ action: "create", artboards: [{ name: "Home", html: "x" }] })
    return (await read("home")).artboards[0]!.id
  }

  it("is one step per Agent Run, undone and redone whole", async () => {
    const id = await home()
    await tool({ action: "update", id, html: "y" }, "s1", "r2")
    await tool(
      { action: "create", artboards: [{ name: "About", html: "z" }] },
      "s1",
      "r2"
    )
    const undone = await ask<DesignSnapshot>("undo", { design: "home" })
    expect(undone.record.artboards.map((a) => [a.name, a.html])).toEqual([
      ["Home", "x"],
    ])
    expect(undone.redo).toBe("Updated Home; Added About")
    const redone = await ask<DesignSnapshot>("redo", { design: "home" })
    expect(redone.record.artboards.map((a) => a.html)).toEqual(["y", "z"])
    expect(redone.revision).toBeGreaterThan(undone.revision)
  })

  it("keeps another Session's steps apart, and the person's", async () => {
    const id = await home()
    await tool({ action: "open", id: "home" }, "s2")
    await tool({ action: "update", id, html: "y" }, "s2", "r1")
    await ask("ops", { design: "home", ops: [{ op: "move", id, x: 5 }] })
    const { steps } = await ask<{ steps: HistoryEntry[] }>("history", {
      design: "home",
    })
    expect(steps.map((s) => [s.author, s.summary])).toEqual([
      ["user", "Moved Home"],
      ["agent", "Updated Home"],
      ["agent", "Added Home"],
    ])
  })

  it("drops the redo branch on a new step, and restores a past step", async () => {
    const id = await home()
    await ask("ops", { design: "home", ops: [{ op: "move", id, x: 5 }] })
    await ask("undo", { design: "home" })
    await ask("ops", { design: "home", ops: [{ op: "move", id, x: 9 }] })
    const snap = await ask<DesignSnapshot>("read", { design: "home" })
    expect(snap.redo).toBeUndefined()
    const { steps } = await ask<{ steps: HistoryEntry[] }>("history", {
      design: "home",
    })
    expect(steps).toHaveLength(2)
    const added = steps[1]!.id
    const at = await ask<{ record: DesignRecord }>("at", {
      design: "home",
      step: added,
    })
    expect(at.record.artboards[0]!.x).toBe(0)
    const restored = await ask<DesignSnapshot>("restore", {
      design: "home",
      step: added,
    })
    expect(restored.record.artboards[0]!.x).toBe(0)
    expect(restored.undo).toBe("Restored to Added Home")
    expect(await ask("restore", { design: "home", step: "nope" })).toEqual({
      refused: "gone",
    })
  })

  it(`keeps the newest ${KEPT_STEPS} steps`, async () => {
    const id = await home()
    for (let x = 1; x <= KEPT_STEPS + 2; x++)
      await ask("ops", { design: "home", ops: [{ op: "move", id, x }] })
    const { steps } = await ask<{ steps: HistoryEntry[] }>("history", {
      design: "home",
    })
    expect(steps).toHaveLength(KEPT_STEPS)
  }, 60_000)

  it("applies writes that cross in order, losing none", async () => {
    const id = await home()
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        ask("ops", {
          design: "home",
          ops: [
            {
              op: "comment",
              comment: {
                id: `c${i}`,
                artboard: id,
                x: 0,
                y: 0,
                text: "t",
                at: 0,
              },
            },
          ],
        })
      )
    )
    expect((await read("home")).comments).toHaveLength(10)
  })
})

describe("watching a Design", () => {
  it("hears every write, from any Session, until it stops", async () => {
    const id = (await tool({ action: "new", name: "Home" }), "home")
    await ask("watch", { design: id }, "s2", "c2")
    events = []
    await tool({
      action: "create",
      artboards: [{ name: "Home", html: "x" }],
    })
    await ask("ops", { design: id, ops: [{ op: "rename", name: "Start" }] })
    const changed = events.filter((e) => e.event === "design_changed")
    expect(changed).toHaveLength(2)
    expect(changed[0]).toMatchObject({
      sessionId: "s2",
      payload: { design: id },
    })
    board.closeClient!("c2")
    events = []
    await ask("ops", { design: id, ops: [{ op: "rename", name: "Again" }] })
    expect(events).toEqual([])
  })

  it("deletes a Design and leaves no Session on it", async () => {
    await tool({ action: "new", name: "Home" })
    await tool({ action: "open", id: "home" }, "s2")
    events = []
    await ask("delete", { design: "home" })
    expect(await current("s1")).toBeNull()
    expect(await current("s2")).toBeNull()
    expect(events.map((e) => [e.sessionId, e.event])).toEqual(
      expect.arrayContaining([
        ["s1", "current_changed"],
        ["s2", "current_changed"],
      ])
    )
    await expect(ask("read", { design: "home" })).rejects.toThrow(
      "no Design home"
    )
  })
})
