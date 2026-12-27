/*
 * Where a Project keeps its Designs (adr/0014), and which one each Session
 * has open.
 *
 *   <project>/<Design Folder>/<id>.json         a Design, a document of the Project
 *   <dataDir>/sessions/<session id>.json        a Session's Current Design
 *
 * A Design's id is its file's name: a slug of its name when it was made,
 * kept when it is renamed. Only plain slugs are ever turned into a path.
 * The Design History is history.ts's, also in the data folder.
 */

import { randomBytes } from "node:crypto"
import {
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import path from "node:path"

import type { ExtensionCallContext } from "@workbench/extension-api"

import {
  DesignRefusal,
  UNTITLED,
  type DesignRecord,
  type DesignSummary,
} from "./design.ts"
import { DEFAULT_DESIGN_FOLDER, DESIGN_FOLDER_SETTING } from "./manifest.ts"

/** What every storage call needs of a call into the Host Part. */
export type Place = Pick<
  ExtensionCallContext,
  "sessionId" | "projectPath" | "dataDir" | "settings"
>

/** The longest a Design's id is. */
export const ID_LENGTH = 40
const PLAIN_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** `id` if it is a plain slug, else a refusal: never resolved as a path. */
export function plainId(id: unknown): string {
  if (typeof id !== "string" || !PLAIN_ID.test(id) || id.length > ID_LENGTH)
    throw new DesignRefusal(`${String(id)} is not a Design id`)
  return id
}

/** A Design's name as an id: lowercase letters, digits and dashes. */
export function slugOf(name: string, length = ID_LENGTH): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, length)
    .replace(/-+$/, "")
  return slug || "design"
}

/** The Design Folder's relative path, as the Project chose it. */
export const folderSetting = (place: Place) =>
  place.settings[DESIGN_FOLDER_SETTING] || DEFAULT_DESIGN_FOLDER

const missing = (error: unknown) =>
  error instanceof Error &&
  "code" in error &&
  (error.code === "ENOENT" || error.code === "ENOTDIR")

/** `file`'s real path, through the nearest folder above it that is there. */
async function realOrNearest(file: string): Promise<string> {
  try {
    return await realpath(file)
  } catch (error) {
    const parent = path.dirname(file)
    if (!missing(error) || parent === file) throw error
    return path.join(await realOrNearest(parent), path.basename(file))
  }
}

function refuseOutside(project: string, folder: string) {
  const relative = path.relative(project, folder)
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
    throw new DesignRefusal(
      "The Design Folder is outside the Project; choose one inside it in Settings."
    )
}

/**
 * The Design Folder's real path, refused if it is outside the Project once
 * symlinks are followed. `make` creates it, checking before and after.
 */
export async function designFolder(place: Place, make = false) {
  const project = await realpath(place.projectPath)
  const wanted = path.resolve(project, folderSetting(place))
  refuseOutside(project, await realOrNearest(wanted))
  if (!make) return realOrNearest(wanted)
  await mkdir(wanted, { recursive: true })
  const real = await realpath(wanted)
  refuseOutside(project, real)
  return real
}

export const designFile = (folder: string, id: string) =>
  path.join(folder, `${plainId(id)}.json`)

export async function exists(file: string) {
  try {
    return (await stat(file)).isFile()
  } catch (error) {
    if (missing(error)) return false
    throw error
  }
}

/** An id for a Design called `name`, unused in `folder`: `-2`, `-3`… */
export async function freeId(folder: string, name: string) {
  const base = slugOf(name)
  if (!(await exists(designFile(folder, base)))) return base
  for (let n = 2; ; n++) {
    const suffix = `-${n}`
    const id = `${slugOf(name, ID_LENGTH - suffix.length)}${suffix}`
    if (!(await exists(designFile(folder, id)))) return id
  }
}

/** Write `value` whole, through a rename, so no reader sees half of it. */
export async function writeWhole(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${randomBytes(4).toString("hex")}.tmp`
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`)
  await rename(temp, file)
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? value : [])

/** A record as this version reads it, whatever is missing from the file. */
function normal(parsed: Partial<DesignRecord>, id: string): DesignRecord {
  return {
    version: 2,
    id,
    name:
      typeof parsed.name === "string" && parsed.name.trim()
        ? parsed.name
        : UNTITLED,
    createdAt: Number(parsed.createdAt) || 0,
    updatedAt: Number(parsed.updatedAt) || 0,
    artboards: list(parsed.artboards),
    comments: list(parsed.comments),
  }
}

/** The Design in `file`, or a refusal saying there is none. */
export async function readRecord(file: string): Promise<DesignRecord> {
  const id = path.basename(file, ".json")
  let raw: string
  try {
    raw = await readFile(file, "utf8")
  } catch (error) {
    if (missing(error))
      throw new DesignRefusal(
        `there is no Design ${id} in this Project; \`designs\` lists the ids there are`
      )
    throw error
  }
  try {
    return normal(JSON.parse(raw) as Partial<DesignRecord>, id)
  } catch {
    throw new DesignRefusal(`the Design ${id} is not a Design's JSON`)
  }
}

/**
 * Write `record` as `file`'s Design, its `updatedAt` later than `previous`
 * by a millisecond at least, so it is a revision no write had before.
 */
export async function writeRecord(
  file: string,
  record: DesignRecord,
  previous = 0
): Promise<DesignRecord> {
  const stamped = {
    ...record,
    id: path.basename(file, ".json"),
    updatedAt: Math.max(Date.now(), previous + 1),
  }
  await writeWhole(file, stamped)
  return stamped
}

/** The Designs in `folder`, the last changed first. */
export async function listDesigns(folder: string): Promise<DesignSummary[]> {
  let names: string[]
  try {
    names = await readdir(folder)
  } catch (error) {
    if (missing(error)) return []
    throw error
  }
  const designs: DesignSummary[] = []
  for (const name of names) {
    const id = /^(.+)\.json$/.exec(name)?.[1]
    if (!id || !PLAIN_ID.test(id) || id.length > ID_LENGTH) continue
    try {
      const record = await readRecord(path.join(folder, name))
      designs.push({
        id,
        name: record.name,
        artboards: record.artboards.length,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        ...(record.artboards[0] ? { cover: record.artboards[0] } : {}),
      })
    } catch {
      // A file that isn't a Design is not one the library can open.
    }
  }
  return designs.sort((a, b) => b.updatedAt - a.updatedAt)
}

// ---- Current Designs ----------------------------------------------------

type Pointer = { projectPath: string; design: string }

const pointerFile = (dataDir: string, sessionId: string) => {
  if (!/^[\w-]+$/.test(sessionId)) throw new Error("Not a Session id")
  return path.join(dataDir, "sessions", `${sessionId}.json`)
}

async function readPointer(file: string): Promise<Pointer | undefined> {
  try {
    const raw = JSON.parse(await readFile(file, "utf8")) as Partial<Pointer>
    if (typeof raw.projectPath !== "string") return undefined
    return { projectPath: raw.projectPath, design: plainId(raw.design) }
  } catch {
    return undefined
  }
}

/** The Session's Current Design, if it has one that is still there. */
export async function readCurrent(place: Place): Promise<string | null> {
  const pointer = await readPointer(pointerFile(place.dataDir, place.sessionId))
  if (!pointer || pointer.projectPath !== place.projectPath) return null
  const folder = await designFolder(place)
  return (await exists(designFile(folder, pointer.design)))
    ? pointer.design
    : null
}

/** Make `design` the Session's Current Design, or leave it with none. */
export async function writeCurrent(place: Place, design: string | null) {
  const file = pointerFile(place.dataDir, place.sessionId)
  if (design === null) await rm(file, { force: true })
  else
    await writeWhole(file, {
      projectPath: place.projectPath,
      design: plainId(design),
    })
}

/** The Sessions of `projectPath` whose Current Design is `design`. */
export async function sessionsShowing(
  dataDir: string,
  projectPath: string,
  design: string
): Promise<string[]> {
  const dir = path.join(dataDir, "sessions")
  const names = await readdir(dir).catch(() => [] as string[])
  const showing: string[] = []
  for (const name of names) {
    const pointer = await readPointer(path.join(dir, name))
    if (pointer?.projectPath === projectPath && pointer.design === design)
      showing.push(name.replace(/\.json$/, ""))
  }
  return showing
}
