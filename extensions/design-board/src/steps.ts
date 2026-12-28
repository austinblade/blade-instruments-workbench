/*
 * A Design's History, as steps: what a batch of ops changed, put back for
 * Undo or Redo, and two steps joined into one (an Agent's Run).
 */

import type { DesignRecord, DesignStep, StepSide } from "./design.ts"

/** The top-level fields a step records; `updatedAt` is when it was written, not what changed. */
const STEP_FIELDS = ["name", "createdAt"] as const

const same = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b)

/**
 * What a batch changed, as a step's two sides: only the artboards and comments
 * that differ, by id, and the fields that do. Undefined when nothing did.
 */
export function diffDesign(
  before: DesignRecord,
  after: DesignRecord
): { before: StepSide; after: StepSide } | undefined {
  const was: StepSide = {}
  const now: StepSide = {}
  const items = <T extends { id: string }>(
    from: T[],
    to: T[],
    key: "artboards" | "comments",
    orderKey: "artboardOrder" | "commentOrder"
  ) => {
    const old = new Map(from.map((item) => [item.id, item]))
    const next = new Map(to.map((item) => [item.id, item]))
    const changed: [Record<string, T | null>, Record<string, T | null>] = [
      {},
      {},
    ]
    for (const id of new Set([...old.keys(), ...next.keys()])) {
      if (same(old.get(id), next.get(id))) continue
      changed[0][id] = old.get(id) ?? null
      changed[1][id] = next.get(id) ?? null
    }
    if (Object.keys(changed[0]).length) {
      ;(was as Record<string, unknown>)[key] = changed[0]
      ;(now as Record<string, unknown>)[key] = changed[1]
    }
    if (
      !same(
        from.map((i) => i.id),
        to.map((i) => i.id)
      )
    ) {
      was[orderKey] = from.map((i) => i.id)
      now[orderKey] = to.map((i) => i.id)
    }
  }
  items(before.artboards, after.artboards, "artboards", "artboardOrder")
  items(before.comments, after.comments, "comments", "commentOrder")
  for (const field of STEP_FIELDS) {
    if (same(before[field], after[field])) continue
    was.fields = { ...was.fields, [field]: before[field] }
    now.fields = { ...now.fields, [field]: after[field] }
  }
  return Object.keys(now).length ? { before: was, after: now } : undefined
}

/** The newest steps a design's history keeps; older ones are dropped, the oldest first. */
export const KEPT_STEPS = 500

/** The record with one side of a step put back: undo applies `before`, redo `after`. */
export function applyStep(record: DesignRecord, side: StepSide): DesignRecord {
  const items = <T extends { id: string }>(
    list: T[],
    changed: Record<string, T | null> | undefined,
    order: string[] | undefined
  ): T[] => {
    const byId = new Map(list.map((item) => [item.id, item]))
    for (const [id, item] of Object.entries(changed ?? {})) {
      if (item) byId.set(id, item)
      else byId.delete(id)
    }
    // The step's order where it kept one, then anything it did not name, as it was.
    const ids = [...(order ?? list.map((i) => i.id)), ...byId.keys()]
    return [...new Set(ids)].flatMap((id) => byId.get(id) ?? [])
  }
  return {
    ...record,
    ...side.fields,
    artboards: items(record.artboards, side.artboards, side.artboardOrder),
    comments: items(record.comments, side.comments, side.commentOrder),
  }
}

/**
 * Two steps in a row as one: `earlier`'s before under `later`'s, `later`'s
 * after over `earlier`'s. What an agent's run is, however many calls it made.
 */
export function mergeSteps(earlier: DesignStep, later: DesignStep): DesignStep {
  const under = (top: StepSide, bottom: StepSide): StepSide => ({
    artboards:
      top.artboards || bottom.artboards
        ? { ...bottom.artboards, ...top.artboards }
        : undefined,
    comments:
      top.comments || bottom.comments
        ? { ...bottom.comments, ...top.comments }
        : undefined,
    artboardOrder: top.artboardOrder ?? bottom.artboardOrder,
    commentOrder: top.commentOrder ?? bottom.commentOrder,
    fields:
      top.fields || bottom.fields
        ? { ...bottom.fields, ...top.fields }
        : undefined,
  })
  const summaries = [
    ...new Set([...earlier.summary.split("; "), ...later.summary.split("; ")]),
  ]
  return {
    ...earlier,
    at: later.at,
    summary: summaries.join("; "),
    before: prune(under(earlier.before, later.before)),
    after: prune(under(later.after, earlier.after)),
  }
}

function prune(side: StepSide): StepSide {
  return Object.fromEntries(
    Object.entries(side).filter(([, value]) => value !== undefined)
  ) as StepSide
}
