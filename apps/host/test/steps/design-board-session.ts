import { readdirSync } from "node:fs"
import { join, relative } from "node:path"

import type { RuntimeToolResult } from "@workbench/agent-runtime"
import { expect } from "vitest"

import { world, type World } from "../world.ts"

/*
 * How design-board.ts's steps reach the Design Board at the `@host` Seam:
 * the Agent draws through its `design` tool, as an Agent Runtime would
 * call it; the board's requests go through my Client. Designs and
 * Artboards are named in the Scenario and their ids looked up here.
 */

export const EXTENSION = "design-board"
export const TOOL = "design"
export const PROJECT = "~/dev/tally"
const DEFAULT_FOLDER = ".agents/designs"

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

type Artboard = { id: string; name: string; html: string }
type Comment = {
  id: string
  text: string
  resolved?: boolean
  replies: { author: string; text: string }[]
}
export type Design = {
  id: string
  name: string
  artboards: Artboard[]
  comments: Comment[]
}
export type Snapshot = { record: Design; revision: number }

/** What a Scenario remembers between its steps, for its World only. */
type Memory = {
  world: World
  folder: string
  result?: RuntimeToolResult
  opened?: unknown
  /** The Design a step last named: "it", "that Design". */
  design?: string
  /** The Design Comment a step last named. */
  comment?: string
  /** What one turn added and updated, as [name, html]. */
  turn?: [string, string][]
  /** An Artboard's html before a step that should leave it alone. */
  before?: string
  refused?: unknown
}
let memory: Memory | undefined
export const remembered = (): Memory => {
  if (memory?.world !== world())
    memory = { world: world(), folder: DEFAULT_FOLDER }
  return memory
}

export async function openSession(path = PROJECT) {
  const w = world()
  w.project(path)
  w.sessionId = await (await w.mine()).open(path)
  return w.sessionId
}

const session = async () => world().sessionId ?? openSession()

export async function ask<T>(action: string, payload: unknown = {}) {
  return (await (
    await world().mine()
  ).extensionRequest(await session(), EXTENSION, action, payload)) as T
}

/** The Agent calls `design`, and the Clients hear what it opened. */
export async function call(input: Record<string, unknown>) {
  const m = remembered()
  const client = await world().mine()
  const id = await session()
  const off = client.onViewOpened((event) => {
    if (event.extensionId === EXTENSION) m.opened = event
  })
  try {
    m.result = await world().runtime.invokeTool(id, TOOL, input)
    await client.listSessions()
  } finally {
    off()
  }
  return m.result
}

export async function succeeds(input: Record<string, unknown>) {
  const result = await call(input)
  expect(result.isError, result.text).not.toBe(true)
  return result
}

export const current = async () =>
  (await ask<{ current: string | null }>("state")).current

export async function currentDesign() {
  const id = await current()
  if (!id) throw new Error("The Session has no Current Design")
  return (await ask<Snapshot>("read", { design: id })).record
}

export async function designNamed(name: string) {
  const { designs } = await ask<{ designs: { id: string; name: string }[] }>(
    "library"
  )
  const found = designs.find((d) => d.name === name)
  if (!found) throw new Error(`The Project has no Design named ${name}`)
  return (await ask<Snapshot>("read", { design: found.id })).record
}

export async function artboard(name: string) {
  const found = (await currentDesign()).artboards.find((a) => a.name === name)
  if (!found) throw new Error(`The Current Design has no Artboard ${name}`)
  return found
}

/** A Session whose Current Design has an Artboard `name`. */
export async function withArtboard(name: string, html = `<h1>${name}</h1>`) {
  await openSession()
  await succeeds({ action: "create", artboards: [{ name, html }] })
}

/** The Agent's next calls are a new Run: I prompt, and it replies. */
export async function nextTurn() {
  const w = world()
  const mine = await w.mine()
  await new Promise((resolve) => setTimeout(resolve, 5))
  await mine.prompt(w.session(), "Go on")
  await poll(async () => (await w.listed())?.status).toBe("idle")
}

export const designFile = async () => {
  const m = remembered()
  const id = m.design ?? (await current())
  return join(world().path(PROJECT), m.folder, `${id}.json`)
}

/** Every file under `dir`, relative to it. */
export function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort()
}

export function chooseFolder(folder: string) {
  remembered().folder = folder
  return world()
    .mine()
    .then((client) =>
      client.setExtensionSetting(PROJECT, EXTENSION, "folder", folder)
    )
}
