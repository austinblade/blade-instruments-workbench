/*
 * Every read and write of a Project's Designs, and their Histories. Every
 * write goes through this one Host, so the writes to one Design file wait
 * their turn (a queue per file) and each applies to the record as it is
 * then: no write is ever lost to another, and none needs a guard.
 */

import { rm } from "node:fs/promises"

import type { DesignOp, DesignRecord } from "./design.ts"
import { DesignRefusal, emptyDesign } from "./design.ts"
import {
  designFile,
  designFolder,
  exists,
  freeId,
  listDesigns,
  plainId,
  readRecord,
  writeRecord,
  type Place,
} from "./files.ts"
import {
  designAt,
  entries,
  historyFile,
  noteStep,
  readHistory,
  recordStep,
  removeHistory,
  stepped,
  type Author,
} from "./history.ts"
import type { DesignSnapshot, RestoreRefusal } from "./protocol.ts"
import { applyDesignOp } from "./reduce.ts"
import { diffDesign } from "./steps.ts"

/** A write to a Design: which file, and its new revision. */
export type Written = { file: string; design: string; revision: number }

type Located = { design: string; file: string; history: string }

export type DesignStore = ReturnType<typeof createDesignStore>

/** Run `work` after every earlier one for the same key, whatever they did. */
function queues() {
  const tails = new Map<string, Promise<unknown>>()
  return <T>(key: string, work: () => Promise<T>): Promise<T> => {
    const done = (tails.get(key) ?? Promise.resolve()).then(work, work)
    const tail = done.catch(() => {})
    tails.set(key, tail)
    void tail.then(() => {
      if (tails.get(key) === tail) tails.delete(key)
    })
    return done
  }
}

export function createDesignStore(onWrite: (written: Written) => void) {
  const serial = queues()

  async function locate(place: Place, id: unknown): Promise<Located> {
    const design = plainId(id)
    const file = designFile(await designFolder(place), design)
    return { design, file, history: historyFile(place.dataDir, file) }
  }

  async function snapshot(
    at: Located,
    record?: DesignRecord
  ): Promise<DesignSnapshot> {
    const now = record ?? (await readRecord(at.file))
    const history = await readHistory(at.history)
    const undo = history.steps.at(-1)?.summary
    const redo = history.undone.at(-1)?.summary
    return {
      record: now,
      revision: now.updatedAt,
      ...(undo !== undefined ? { undo } : {}),
      ...(redo !== undefined ? { redo } : {}),
    }
  }

  async function written(
    at: { design: string; file: string },
    record: DesignRecord,
    previous: number
  ) {
    const saved = await writeRecord(at.file, record, previous)
    onWrite({ file: at.file, design: at.design, revision: saved.updatedAt })
    return saved
  }

  /** Make a Design called `name`, from `base` or empty, with an id of its own. */
  async function create(place: Place, name: string, base?: DesignRecord) {
    const folder = await designFolder(place, true)
    return serial(folder, async () => {
      const design = await freeId(folder, name)
      const file = designFile(folder, design)
      const history = historyFile(place.dataDir, file)
      // A History left by a file deleted outside the Workbench is not this one's.
      await removeHistory(history)
      const at = Date.now()
      const record = {
        ...(base ?? emptyDesign()),
        id: design,
        name,
        createdAt: at,
      }
      return written({ design, file }, record, 0)
    })
  }

  async function step(place: Place, id: unknown, direction: "undo" | "redo") {
    const at = await locate(place, id)
    return serial(at.file, async () => {
      const record = await readRecord(at.file)
      const taken = stepped(record, await readHistory(at.history), direction)
      if (!taken) throw new DesignRefusal(`There is nothing to ${direction}.`)
      const saved = await written(at, taken.record, record.updatedAt)
      await noteStep(at.history, direction, taken.step.id)
      return snapshot(at, saved)
    })
  }

  return {
    folder: (place: Place) => designFolder(place),
    list: async (place: Place) => listDesigns(await designFolder(place)),
    async exists(place: Place, id: unknown) {
      return exists((await locate(place, id)).file)
    },
    async read(place: Place, id: unknown) {
      return readRecord((await locate(place, id)).file)
    },
    async snapshot(place: Place, id: unknown) {
      return snapshot(await locate(place, id))
    },
    /** The file a Design is in, for whoever watches it. */
    file: async (place: Place, id: unknown) => (await locate(place, id)).file,
    create: (place: Place, name: string) =>
      create(place, name.trim() || emptyDesign().name),
    async duplicate(place: Place, id: unknown, name?: string) {
      const from = await readRecord((await locate(place, id)).file)
      return create(place, name?.trim() || `${from.name} copy`, from)
    },
    /** Apply `ops`, in order or not at all, as one step by `author`. */
    async change(place: Place, id: unknown, ops: DesignOp[], author: Author) {
      const at = await locate(place, id)
      return serial(at.file, async () => {
        const before = await readRecord(at.file)
        const after = ops.reduce(applyDesignOp, before)
        if (!diffDesign(before, after)) return before
        const saved = await written(at, after, before.updatedAt)
        await recordStep(at.history, before, saved, author)
        return saved
      })
    },
    undo: (place: Place, id: unknown) => step(place, id, "undo"),
    redo: (place: Place, id: unknown) => step(place, id, "redo"),
    async history(place: Place, id: unknown) {
      const at = await locate(place, id)
      return { steps: entries(await readHistory(at.history)) }
    },
    async at(place: Place, id: unknown, stepId: unknown) {
      const at = await locate(place, id)
      const record = designAt(
        await readRecord(at.file),
        await readHistory(at.history),
        String(stepId)
      )
      if (!record)
        throw new DesignRefusal("The Design History has no such step.")
      return { record }
    },
    async restore(
      place: Place,
      id: unknown,
      stepId: unknown
    ): Promise<DesignSnapshot | { refused: RestoreRefusal }> {
      const at = await locate(place, id)
      return serial(at.file, async () => {
        const record = await readRecord(at.file)
        const history = await readHistory(at.history)
        const step = [...history.steps, ...history.undone].find(
          (s) => s.id === stepId
        )
        const then = step && designAt(record, history, step.id)
        if (!step || !then) return { refused: "gone" as const }
        const saved = await written(at, then, record.updatedAt)
        await recordStep(at.history, record, saved, {
          author: "user",
          summary: `Restored to ${step.summary}`,
        })
        return snapshot(at, saved)
      })
    },
    /** Delete a Design's file and its History. */
    async remove(place: Place, id: unknown) {
      const at = await locate(place, id)
      return serial(at.file, async () => {
        if (!(await exists(at.file))) await readRecord(at.file)
        await rm(at.file, { force: true })
        await removeHistory(at.history)
        return at.design
      })
    },
  }
}
