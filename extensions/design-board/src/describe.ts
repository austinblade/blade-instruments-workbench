/*
 * A batch of ops in a line, as the Design History lists it: "Moved Home,
 * Phone", "Set Highlight to orange", "Commented on Home".
 */

import type { DesignOp, DesignRecord } from "./design.ts"

type Phrase = [verb: string, what: string]
type Names = { artboard(id: string): string; on(comment: string): string }

type Say<K extends DesignOp["op"]> = (
  op: Extract<DesignOp, { op: K }>,
  names: Names,
  record: DesignRecord
) => Phrase[]

const said: { [K in DesignOp["op"]]: Say<K> } = {
  add: (op) => [["Added", op.artboard.name]],
  update: (op, { artboard }) =>
    op.patch.name !== undefined &&
    op.patch.html === undefined &&
    op.patch.tweaks === undefined
      ? [["Renamed", `${artboard(op.id)} to ${op.patch.name}`]]
      : [["Updated", artboard(op.id)]],
  edit: (op, { artboard }) => [["Edited", artboard(op.id)]],
  move: (op, { artboard }) => [["Moved", artboard(op.id)]],
  resize: (op, { artboard }) => [
    ["Resized", `${artboard(op.id)} to ${op.width ?? "…"}×${op.height ?? "…"}`],
  ],
  remove: (op, { artboard }) => [["Removed", artboard(op.id)]],
  tweak: (op, _names, record) => {
    const tweaks = record.artboards.find((a) => a.id === op.id)?.tweaks
    return Object.entries(op.values).map(([key, value]): Phrase => {
      const label = tweaks?.find((t) => t.key === key)?.label ?? key
      return value === null
        ? ["Reset", label]
        : ["Set", `${label} to ${String(value)}`]
    })
  },
  comment: (op, { artboard }) => [
    ["Commented on", artboard(op.comment.artboard)],
  ],
  reply: (op, { on }) => [["Replied on", on(op.id)]],
  resolve: (op, { on }) => [
    [
      op.resolved
        ? "Resolved a Design Comment on"
        : "Reopened a Design Comment on",
      on(op.id),
    ],
  ],
  uncomment: (op, { on }) => [["Deleted a Design Comment on", on(op.id)]],
  rename: (op) => [["Renamed the Design to", op.name.trim()]],
}

/**
 * Names are the record's before the batch, so a removed Artboard is still
 * named.
 */
export function describeOps(record: DesignRecord, ops: DesignOp[]): string {
  const added = new Map(
    ops.flatMap((o) =>
      o.op === "add" ? [[o.artboard.id, o.artboard.name] as const] : []
    )
  )
  const artboard = (id: string) =>
    record.artboards.find((a) => a.id === id)?.name ?? added.get(id) ?? id
  const on = (comment: string) =>
    artboard(record.comments.find((c) => c.id === comment)?.artboard ?? comment)
  const names = { artboard, on }
  const grouped = new Map<string, string[]>()
  for (const op of ops)
    for (const [verb, what] of (said[op.op] as Say<DesignOp["op"]>)(
      op,
      names,
      record
    )) {
      const list = grouped.get(verb) ?? []
      if (!list.includes(what)) list.push(what)
      grouped.set(verb, list)
    }
  return (
    [...grouped]
      .map(([verb, what]) => `${verb} ${what.join(", ")}`)
      .join("; ") || "Changed the Design"
  )
}
