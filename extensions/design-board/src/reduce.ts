/*
 * The reducer: one op applied to a Design's record, giving a new record.
 * The one given is never changed. An op the record can't take throws a
 * DesignRefusal, and nothing is applied.
 */

import {
  DEFAULT_ARTBOARD,
  DesignRefusal,
  type Artboard,
  type DesignComment,
  type DesignOp,
  type DesignRecord,
  type HtmlEdit,
  type NewArtboard,
} from "./design.ts"
import { checked, keptValues, tweakValue } from "./validate.ts"

/** The space left between a placed Artboard and the one before it. */
const GAP = 120

function find(record: DesignRecord, id: string): Artboard {
  const artboard = record.artboards.find((a) => a.id === id)
  if (!artboard)
    throw new DesignRefusal(
      `there is no Artboard ${id}; \`list\` shows the ids there are`
    )
  return artboard
}

function findComment(record: DesignRecord, id: string): DesignComment {
  const comment = record.comments.find((c) => c.id === id)
  if (!comment) throw new DesignRefusal(`there is no Design Comment ${id}`)
  return comment
}

function replace(record: DesignRecord, artboard: Artboard): DesignRecord {
  return {
    ...record,
    artboards: record.artboards.map((a) =>
      a.id === artboard.id ? artboard : a
    ),
  }
}

function replaceComment(
  record: DesignRecord,
  comment: DesignComment
): DesignRecord {
  return {
    ...record,
    comments: record.comments.map((c) => (c.id === comment.id ? comment : c)),
  }
}

function replaceOnce(
  source: string,
  edit: HtmlEdit,
  id: string,
  index: number
): string {
  if (typeof edit.oldText !== "string" || !edit.oldText)
    throw new DesignRefusal(`edit ${index + 1} on ${id} has no oldText`)
  if (typeof edit.newText !== "string")
    throw new DesignRefusal(`edit ${index + 1} on ${id} has no newText`)
  const count = source.split(edit.oldText).length - 1
  if (count === 0)
    throw new DesignRefusal(
      `edit ${index + 1}'s oldText is not in ${id}'s html. The Design may have changed since you read it (the person can undo a change), so \`read\` ${id} again and copy the text exactly`
    )
  if (count > 1)
    throw new DesignRefusal(
      `edit ${index + 1}'s oldText occurs ${count} times in ${id}; include more around it so it occurs once`
    )
  const at = source.indexOf(edit.oldText)
  return (
    source.slice(0, at) + edit.newText + source.slice(at + edit.oldText.length)
  )
}

/** A new Artboard goes to the right of the last one, top-aligned with it. */
function place(record: DesignRecord, artboard: NewArtboard): Artboard {
  const last = record.artboards[record.artboards.length - 1]
  return checked({
    ...artboard,
    x: artboard.x ?? (last ? last.x + last.width + GAP : 0),
    y: artboard.y ?? (last ? last.y : 0),
    width: artboard.width ?? DEFAULT_ARTBOARD.width,
    height: artboard.height ?? DEFAULT_ARTBOARD.height,
  })
}

type Apply<K extends DesignOp["op"]> = (
  record: DesignRecord,
  op: Extract<DesignOp, { op: K }>
) => DesignRecord

const artboardOps: {
  [
    K in "add" | "update" | "edit" | "move" | "resize" | "remove" | "tweak"
  ]: Apply<K>
} = {
  add(record, op) {
    if (record.artboards.some((a) => a.id === op.artboard.id))
      throw new DesignRefusal(
        `an Artboard with id ${op.artboard.id} is already there`
      )
    return {
      ...record,
      artboards: [...record.artboards, place(record, op.artboard)],
    }
  },
  update(record, op) {
    const artboard = find(record, op.id)
    for (const key of Object.keys(op.patch))
      if (!["name", "html", "tweaks"].includes(key))
        throw new DesignRefusal(
          `an update changes name, html or tweaks, not ${key}`
        )
    const next = checked({ ...artboard, ...op.patch })
    return replace(record, { ...next, values: keptValues(next) })
  },
  edit(record, op) {
    const artboard = find(record, op.id)
    if (!op.edits.length)
      throw new DesignRefusal(
        "an edit names at least one oldText and its newText"
      )
    const html = op.edits.reduce(
      (source, edit, i) => replaceOnce(source, edit, artboard.id, i),
      artboard.html
    )
    return replace(record, { ...artboard, html })
  },
  move(record, op) {
    const artboard = find(record, op.id)
    return replace(
      record,
      checked({ ...artboard, x: op.x ?? artboard.x, y: op.y ?? artboard.y })
    )
  },
  resize(record, op) {
    const artboard = find(record, op.id)
    return replace(
      record,
      checked({
        ...artboard,
        width: op.width ?? artboard.width,
        height: op.height ?? artboard.height,
      })
    )
  },
  remove(record, op) {
    find(record, op.id)
    return {
      ...record,
      artboards: record.artboards.filter((a) => a.id !== op.id),
      comments: record.comments.filter((c) => c.artboard !== op.id),
    }
  },
  tweak(record, op) {
    const artboard = find(record, op.id)
    const values = { ...artboard.values }
    for (const [key, value] of Object.entries(op.values)) {
      const tweak = artboard.tweaks?.find((t) => t.key === key)
      if (!tweak)
        throw new DesignRefusal(`${artboard.name} has no Tweak ${key}`)
      if (value === null) delete values[key]
      else values[key] = tweakValue(tweak, value)
    }
    return replace(record, { ...artboard, values })
  },
}

const commentOps: {
  [K in "comment" | "reply" | "resolve" | "uncomment" | "rename"]: Apply<K>
} = {
  comment(record, { comment }) {
    find(record, comment.artboard)
    if (record.comments.some((c) => c.id === comment.id))
      throw new DesignRefusal(
        `a Design Comment with id ${comment.id} is already there`
      )
    if (!comment.text?.trim())
      throw new DesignRefusal("a Design Comment needs text")
    if (![comment.x, comment.y].every(Number.isFinite))
      throw new DesignRefusal("a Design Comment's pin is at numbers")
    return {
      ...record,
      comments: [
        ...record.comments,
        { ...comment, replies: comment.replies ?? [] },
      ],
    }
  },
  reply(record, op) {
    const comment = findComment(record, op.id)
    if (!op.reply.text?.trim()) throw new DesignRefusal("a reply needs text")
    return replaceComment(record, {
      ...comment,
      replies: [...comment.replies, op.reply],
    })
  },
  resolve(record, op) {
    return replaceComment(record, {
      ...findComment(record, op.id),
      resolved: op.resolved,
    })
  },
  uncomment(record, op) {
    findComment(record, op.id)
    return {
      ...record,
      comments: record.comments.filter((c) => c.id !== op.id),
    }
  },
  rename(record, op) {
    const name = typeof op.name === "string" ? op.name.trim() : ""
    if (!name) throw new DesignRefusal("a Design's name is not blank")
    return { ...record, name }
  },
}

const ops = { ...artboardOps, ...commentOps }

/** Apply one op, returning a new record; the one given is never changed. */
export function applyDesignOp(
  record: DesignRecord,
  op: DesignOp
): DesignRecord {
  const apply = ops[op.op] as Apply<DesignOp["op"]> | undefined
  if (!apply) throw new DesignRefusal(`there is no op ${String(op.op)}`)
  return apply(record, op)
}
