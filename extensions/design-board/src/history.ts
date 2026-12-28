/*
 * A Design's History (contexts/extensions/CONTEXT.md), in the Extension's
 * data folder, never in the Project:
 *
 *   <dataDir>/history/<hash of the Design file's real path>.jsonl
 *
 * so a Worktree's copy of a Design has a History of its own. The file is a
 * log of steps, undos and redos, folded on read, so a writer only appends,
 * until there are more than KEPT_STEPS, when it is written again with the
 * newest. Undo applies the newest step's `before`, redo its `after`; a new
 * step drops what could be redone.
 */

import { createHash, randomBytes } from "node:crypto"
import {
  appendFile,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises"
import path from "node:path"

import type { DesignRecord, DesignStep } from "./design.ts"
import type { HistoryEntry } from "./protocol.ts"
import { applyStep, diffDesign, KEPT_STEPS, mergeSteps } from "./steps.ts"

type HistoryEvent =
  | ({ type: "step" } & DesignStep)
  | { type: "undo" | "redo"; step: string; at: number }
  | { type: "dropped"; count: number }

/** A History, folded: its steps, oldest first; those undone, the next redo last. */
export type History = {
  steps: DesignStep[]
  undone: DesignStep[]
  dropped: number
}

/** Who made a change and what it is called; an Agent's steps of one Run are one. */
export type Author = Pick<DesignStep, "author" | "summary" | "run">

/** Where the History of the Design in `designFile` (a real path) is kept. */
export function historyFile(dataDir: string, designFile: string) {
  const key = createHash("sha256").update(designFile).digest("hex")
  return path.join(dataDir, "history", `${key.slice(0, 32)}.jsonl`)
}

function fold(history: History, event: HistoryEvent) {
  if (event.type === "step") {
    const { type: _type, ...step } = event
    if (history.steps.at(-1)?.id === step.id)
      history.steps[history.steps.length - 1] = step
    else history.steps.push(step)
    history.undone = []
  } else if (event.type === "undo") {
    if (history.steps.at(-1)?.id === event.step)
      history.undone.push(history.steps.pop()!)
  } else if (event.type === "redo") {
    if (history.undone.at(-1)?.id === event.step)
      history.steps.push(history.undone.pop()!)
  } else if (event.type === "dropped") history.dropped += event.count
}

export async function readHistory(file: string): Promise<History> {
  const history: History = { steps: [], undone: [], dropped: 0 }
  const raw = await readFile(file, "utf8").catch(() => "")
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue
    try {
      fold(history, JSON.parse(line) as HistoryEvent)
    } catch {
      // A line cut short by a crash.
    }
  }
  return history
}

async function append(file: string, event: HistoryEvent) {
  await mkdir(path.dirname(file), { recursive: true })
  await appendFile(file, `${JSON.stringify(event)}\n`)
}

/**
 * Append the step from `before` to `after`, if anything changed. An Agent's
 * step in the Run of the newest step, with nothing undone, joins it.
 */
export async function recordStep(
  file: string,
  before: DesignRecord,
  after: DesignRecord,
  author: Author
): Promise<DesignStep | undefined> {
  const diff = diffDesign(before, after)
  if (!diff) return undefined
  let step: DesignStep = {
    id: `s${randomBytes(4).toString("hex")}`,
    at: Date.now(),
    ...author,
    ...diff,
  }
  const history = await readHistory(file)
  const newest = history.steps.at(-1)
  if (
    newest &&
    !history.undone.length &&
    author.author === "agent" &&
    newest.author === "agent" &&
    author.run !== undefined &&
    newest.run === author.run
  )
    step = mergeSteps(newest, step)
  const count = history.steps.length + (step.id === newest?.id ? 0 : 1)
  if (count <= KEPT_STEPS) {
    await append(file, { type: "step", ...step })
    return step
  }
  // Too many: written again with the newest, saying how many went.
  const kept = [...history.steps.filter((s) => s.id !== step.id), step]
  const dropped = history.dropped + kept.length - KEPT_STEPS
  const lines: HistoryEvent[] = [
    { type: "dropped", count: dropped },
    ...kept
      .slice(-KEPT_STEPS)
      .map((s): HistoryEvent => ({ type: "step", ...s })),
  ]
  await writeLines(file, lines)
  return step
}

async function writeLines(file: string, lines: HistoryEvent[]) {
  await mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${randomBytes(4).toString("hex")}.tmp`
  await writeFile(temp, lines.map((l) => `${JSON.stringify(l)}\n`).join(""))
  await rename(temp, file)
}

/** The step Undo (or Redo) would take, and the record with it taken. */
export function stepped(
  record: DesignRecord,
  history: History,
  direction: "undo" | "redo"
) {
  const step =
    direction === "undo" ? history.steps.at(-1) : history.undone.at(-1)
  if (!step) return undefined
  const side = direction === "undo" ? step.before : step.after
  return { step, record: applyStep(record, side) }
}

export const noteStep = (
  file: string,
  direction: "undo" | "redo",
  step: string
) => append(file, { type: direction, step, at: Date.now() })

/**
 * `record` as it was just after `stepId`: walked back through the `before`
 * of every later step, or forward through the `after` of the undone ones
 * up to it. Undefined for a step the History doesn't have.
 */
export function designAt(
  record: DesignRecord,
  history: History,
  stepId: string
): DesignRecord | undefined {
  const index = history.steps.findIndex((step) => step.id === stepId)
  if (index >= 0)
    return history.steps
      .slice(index + 1)
      .reduceRight((then, step) => applyStep(then, step.before), record)
  const undone = history.undone.findIndex((step) => step.id === stepId)
  if (undone < 0) return undefined
  return history.undone
    .slice(undone)
    .reduceRight((then, step) => applyStep(then, step.after), record)
}

/** The History as the History panel lists it, the newest step first. */
export function entries(history: History): HistoryEntry[] {
  const entry =
    (undone: boolean) =>
    ({ id, at, author, summary }: DesignStep): HistoryEntry => ({
      id,
      at,
      author,
      summary,
      undone,
    })
  return [
    ...history.undone.map(entry(true)),
    ...[...history.steps].reverse().map(entry(false)),
  ]
}

export const removeHistory = (file: string) => rm(file, { force: true })
