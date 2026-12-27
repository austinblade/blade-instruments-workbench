/*
 * A Design as the fake Host keeps it (fake-designs.ts), and the ops the
 * board sends applied to it: plain data and a few lines, because a test
 * may not import the Extension's own reducer (adr/0009).
 */

export type FakeArtboard = {
  id: string
  name: string
  html: string
  x: number
  y: number
  width: number
  height: number
  tweaks?: Record<string, unknown>[]
  values?: Record<string, unknown>
}
export type FakeComment = {
  id: string
  artboard: string
  text: string
  x: number
  y: number
  resolved?: boolean
  sent?: boolean
  replies: unknown[]
}
export type FakeRecord = {
  version: 2
  id: string
  name: string
  createdAt: number
  updatedAt: number
  artboards: FakeArtboard[]
  comments: FakeComment[]
}
export type Op = { op: string } & Record<string, unknown>

export const clone = <T>(value: T): T => structuredClone(value)
const GAP = 120

function withArtboard(
  record: FakeRecord,
  id: string,
  change: (a: FakeArtboard) => FakeArtboard
) {
  if (!record.artboards.some((a) => a.id === id))
    throw new Error(`there is no Artboard ${id}`)
  return {
    ...record,
    artboards: record.artboards.map((a) => (a.id === id ? change(a) : a)),
  }
}
function withComment(
  record: FakeRecord,
  id: string,
  change: (c: FakeComment) => FakeComment
) {
  return {
    ...record,
    comments: record.comments.map((c) => (c.id === id ? change(c) : c)),
  }
}

/** The ops the board sends, as the Extension's reducer applies them. */
const OPS: Record<string, (r: FakeRecord, op: Op) => FakeRecord> = {
  add: (r, op) => {
    const last = r.artboards.at(-1)
    const a = op.artboard as Partial<FakeArtboard> & {
      id: string
      name: string
      html: string
    }
    const placed = {
      x: last ? last.x + last.width + GAP : 0,
      y: last?.y ?? 0,
      width: 1280,
      height: 800,
      ...a,
    }
    return { ...r, artboards: [...r.artboards, placed] }
  },
  update: (r, op) =>
    withArtboard(r, op.id as string, (a) => ({
      ...a,
      ...(op.patch as object),
    })),
  edit: (r, op) =>
    withArtboard(r, op.id as string, (a) => ({
      ...a,
      html: (op.edits as { oldText: string; newText: string }[]).reduce(
        (html, e) => {
          if (html.split(e.oldText).length !== 2)
            throw new Error(`${e.oldText} is not in the html once`)
          return html.replace(e.oldText, e.newText)
        },
        a.html
      ),
    })),
  move: (r, op) =>
    withArtboard(r, op.id as string, (a) => ({
      ...a,
      x: (op.x as number) ?? a.x,
      y: (op.y as number) ?? a.y,
    })),
  resize: (r, op) =>
    withArtboard(r, op.id as string, (a) => ({
      ...a,
      width: (op.width as number) ?? a.width,
      height: (op.height as number) ?? a.height,
    })),
  remove: (r, op) => ({
    ...withArtboard(r, op.id as string, (a) => a),
    artboards: r.artboards.filter((a) => a.id !== op.id),
    comments: r.comments.filter((c) => c.artboard !== op.id),
  }),
  tweak: (r, op) =>
    withArtboard(r, op.id as string, (a) => {
      const values = { ...a.values }
      for (const [key, value] of Object.entries(op.values as object))
        if (value === null) delete values[key]
        else values[key] = value
      return { ...a, values }
    }),
  comment: (r, op) => ({
    ...r,
    comments: [
      ...r.comments,
      {
        ...(op.comment as FakeComment),
        replies: (op.comment as FakeComment).replies ?? [],
      },
    ],
  }),
  reply: (r, op) =>
    withComment(r, op.id as string, (c) => ({
      ...c,
      replies: [...c.replies, op.reply],
    })),
  resolve: (r, op) =>
    withComment(r, op.id as string, (c) => ({
      ...c,
      resolved: op.resolved as boolean,
    })),
  uncomment: (r, op) => ({
    ...r,
    comments: r.comments.filter((c) => c.id !== op.id),
  }),
  rename: (r, op) => ({ ...r, name: op.name as string }),
}

export const applyOps = (record: FakeRecord, ops: Op[]) =>
  ops.reduce((r, op) => {
    const apply = OPS[op.op]
    if (!apply) throw new Error(`there is no op ${op.op}`)
    return apply(r, op)
  }, record)

let artboardIds = 0
/** An `add` op for an Artboard, its id and html filled in. */
export const addOp = (artboard: Partial<FakeArtboard>): Op => ({
  op: "add",
  artboard: {
    id: `a${++artboardIds}`,
    html: `<h1>${artboard.name}</h1>`,
    ...artboard,
  },
})
