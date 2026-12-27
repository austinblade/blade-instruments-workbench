/*
 * The Agent's `design` tool: draws on the Session's Current Design, and
 * lists, opens, starts and copies the Project's Designs. A refusal comes
 * back as an error the Agent reads to repair its call; nothing is written.
 * The calls of one Run are one step of the Design History, so the person's
 * Undo takes back a whole turn. The Agent never undoes; it edits forward.
 *
 * Ported from driver's `design/index.ts`.
 */

import { randomBytes } from "node:crypto"

import type { AgentToolCall, AgentToolResult } from "@workbench/extension-api"

import { describeOps } from "./describe.ts"
import {
  DesignRefusal,
  emptyDesign,
  tweakValues,
  type Artboard,
  type DesignComment,
  type DesignOp,
  type DesignRecord,
  type DesignSummary,
  type HtmlEdit,
  type NewArtboard,
} from "./design.ts"
import { DESIGN_ACTIONS, type DesignAction } from "./manifest.ts"
import { applyDesignOp } from "./reduce.ts"
import type { DesignStore } from "./store.ts"

/** What the tool needs of the Host Part around it. */
export type ToolDeps = {
  readonly store: DesignStore
  /** Make `design` the Session's Current Design, and tell its Clients. */
  setCurrent(call: AgentToolCall, design: string): Promise<void>
  /** The Session's Current Design, if it has one. */
  current(call: AgentToolCall): Promise<string | null>
  /** Show `design` on the Session's board. */
  show(call: AgentToolCall, design: string): void
}

type Input = {
  action?: DesignAction
  artboards?: unknown[]
  id?: string
  edits?: HtmlEdit[]
  text?: string
  resolve?: boolean
  open?: boolean
} & Partial<Pick<Artboard, "name" | "html" | "width" | "height" | "x" | "y">> &
  Pick<Partial<Artboard>, "tweaks">

type Act = (
  call: AgentToolCall,
  input: Input,
  deps: ToolDeps
) => Promise<string>

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`

/** One line per Design of the Project, its id first, as `open` takes it. */
function designLine(design: DesignSummary, current: string | null) {
  const when = new Date(design.updatedAt)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ")
  return `${design.id} "${design.name}" ${plural(design.artboards, "Artboard")}, last edited ${when}${current === design.id ? " (current)" : ""}`
}

/** One line per Artboard, its id first, because the other actions take it. */
function line(artboard: Artboard, comments: DesignComment[]) {
  const open = comments.filter(
    (c) => c.artboard === artboard.id && !c.resolved
  ).length
  const tweaks = artboard.tweaks?.length
    ? ` Tweaks: ${Object.entries(tweakValues(artboard))
        .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
        .join(", ")}`
    : ""
  const comment = open ? `, ${plural(open, "open Design Comment")}` : ""
  return `${artboard.id} "${artboard.name}" ${artboard.width}×${artboard.height} at (${artboard.x}, ${artboard.y}), ${artboard.html.length} chars${comment}${tweaks}`
}

function commentLine(comment: DesignComment, artboards: Artboard[]) {
  const where =
    artboards.find((a) => a.id === comment.artboard)?.name ?? comment.artboard
  const { element } = comment
  const on = element
    ? ` on ${element.selector}${element.text ? ` ("${element.text}")` : ""}`
    : ""
  const thread = comment.replies
    .map((r) => `\n    ${r.author}: ${r.text}`)
    .join("")
  return `${comment.id} [${comment.resolved ? "resolved" : "open"}] ${where}${on}: ${comment.text}${thread}`
}

const artboardLines = ({ artboards, comments }: DesignRecord) =>
  artboards.length
    ? `\n${artboards.map((a) => line(a, comments)).join("\n")}`
    : "no Artboards yet."

/** The ops an update stands for: a patch, edits, a move, a resize. */
function updateOps(input: Input, id: string): DesignOp[] {
  const ops: DesignOp[] = []
  const patch: Record<string, unknown> = {}
  for (const key of ["name", "html", "tweaks"] as const)
    if (input[key] !== undefined) patch[key] = input[key]
  if (Object.keys(patch).length) ops.push({ op: "update", id, patch })
  if (input.edits?.length) ops.push({ op: "edit", id, edits: input.edits })
  if (input.x !== undefined || input.y !== undefined)
    ops.push({ op: "move", id, x: input.x, y: input.y })
  if (input.width !== undefined || input.height !== undefined)
    ops.push({ op: "resize", id, width: input.width, height: input.height })
  if (!ops.length)
    throw new DesignRefusal(
      "an update names at least one of name, html, edits, tweaks, x, y, width, height"
    )
  return ops
}

function requireId(input: Input): string {
  if (typeof input.id !== "string" || !input.id)
    throw new DesignRefusal(`${input.action} takes an \`id\``)
  return input.id
}

async function opened(call: AgentToolCall, deps: ToolDeps) {
  const design = await deps.current(call)
  if (!design)
    throw new DesignRefusal(
      "this Session has no Current Design yet; `create` makes one, `designs` and `open` pick one"
    )
  return design
}

/** Apply `ops` to the Current Design as this Run's step. */
async function change(
  call: AgentToolCall,
  deps: ToolDeps,
  design: string,
  ops: DesignOp[]
) {
  const record = await deps.store.read(call, design)
  return deps.store.change(call, design, ops, {
    author: "agent",
    summary: describeOps(record, ops),
    run: `${call.sessionId} ${call.runId}`,
  })
}

function newArtboards(input: Input): DesignOp[] {
  const boards = input.artboards
  if (!Array.isArray(boards) || !boards.length)
    throw new DesignRefusal("create takes `artboards`, at least one")
  if (!boards.every((a) => typeof a === "object" && a !== null))
    throw new DesignRefusal(
      "create takes `artboards` as objects, each a `name` and `html`"
    )
  return (boards as Omit<NewArtboard, "id">[]).map((artboard) => ({
    op: "add",
    artboard: { ...artboard, id: `a${randomBytes(4).toString("hex")}` },
  }))
}

const acts: Record<DesignAction, Act> = {
  async designs(call, _input, deps) {
    const designs = await deps.store.list(call)
    const current = await deps.current(call)
    return designs.length
      ? designs.map((d) => designLine(d, current)).join("\n")
      : "This Project has no Designs yet; `new` or `create` starts one."
  },
  async open(call, input, deps) {
    const design = requireId(input)
    const record = await deps.store.read(call, design)
    await deps.setCurrent(call, design)
    deps.show(call, design)
    return `Opened "${record.name}" (${design}): ${artboardLines(record)}`
  },
  async new(call, input, deps) {
    if (!input.name?.trim())
      throw new DesignRefusal("new takes the Design's `name`")
    const record = await deps.store.create(call, input.name)
    await deps.setCurrent(call, record.id)
    deps.show(call, record.id)
    return `Started "${record.name}" (${record.id}), now this Session's Current Design.`
  },
  async duplicate(call, input, deps) {
    const from = input.id ?? (await opened(call, deps))
    const copy = await deps.store.duplicate(call, from, input.name)
    if (input.open) {
      await deps.setCurrent(call, copy.id)
      deps.show(call, copy.id)
    }
    return `Copied ${from} as "${copy.name}" (${copy.id})${input.open ? ", now this Session's Current Design" : "; the Current Design is unchanged"}.`
  },
  async list(call, _input, deps) {
    const design = await deps.current(call)
    if (!design) return "This Session has no Design yet; `create` starts one."
    const record = await deps.store.read(call, design)
    return `Design "${record.name}" (${design}): ${artboardLines(record)}`
  },
  async read(call, input, deps) {
    const record = await deps.store.read(call, await opened(call, deps))
    const id = requireId(input)
    const artboard = record.artboards.find((a) => a.id === id)
    if (!artboard)
      throw new DesignRefusal(
        `there is no Artboard ${id}; \`list\` shows the ids there are`
      )
    return artboard.html
  },
  async create(call, input, deps) {
    const ops = newArtboards(input)
    let design = await deps.current(call)
    if (!design) {
      // Refused before anything is made: a call that can't add its
      // Artboards leaves no empty Design behind.
      ops.reduce(applyDesignOp, emptyDesign())
      const first = ops[0]!
      const name = first.op === "add" ? first.artboard.name : ""
      design = (await deps.store.create(call, name)).id
      await deps.setCurrent(call, design)
    }
    const record = await change(call, deps, design, ops)
    deps.show(call, design)
    const added = new Set(ops.map((o) => (o.op === "add" ? o.artboard.id : "")))
    return `Created:\n${record.artboards
      .filter((a) => added.has(a.id))
      .map((a) => line(a, record.comments))
      .join("\n")}`
  },
  async update(call, input, deps) {
    const id = requireId(input)
    const design = await opened(call, deps)
    const record = await change(call, deps, design, updateOps(input, id))
    deps.show(call, design)
    const artboard = record.artboards.find((a) => a.id === id)!
    return `Updated: ${line(artboard, record.comments)}`
  },
  async remove(call, input, deps) {
    const id = requireId(input)
    await change(call, deps, await opened(call, deps), [{ op: "remove", id }])
    return `Removed ${id}, and its Design Comments.`
  },
  async comments(call, _input, deps) {
    const design = await deps.current(call)
    const { artboards, comments } = design
      ? await deps.store.read(call, design)
      : emptyDesign()
    return comments.length
      ? comments.map((c) => commentLine(c, artboards)).join("\n")
      : "No Design Comments."
  },
  async reply(call, input, deps) {
    const id = requireId(input)
    const ops: DesignOp[] = []
    if (input.text?.trim())
      ops.push({
        op: "reply",
        id,
        reply: { author: "agent", text: input.text, at: Date.now() },
      })
    if (input.resolve !== undefined)
      ops.push({ op: "resolve", id, resolved: input.resolve })
    if (!ops.length)
      throw new DesignRefusal("reply takes `text`, `resolve`, or both")
    await change(call, deps, await opened(call, deps), ops)
    return `Replied to ${id}${input.resolve ? " and resolved it" : ""}.`
  },
}

/** Run one call of the `design` tool. */
export async function runDesignTool(
  call: AgentToolCall,
  deps: ToolDeps
): Promise<AgentToolResult> {
  const input = call.input as Input
  const act = (DESIGN_ACTIONS as readonly string[]).includes(
    String(input.action)
  )
    ? acts[input.action!]
    : undefined
  if (!act)
    return {
      text: `action is one of ${DESIGN_ACTIONS.join(", ")}`,
      isError: true,
    }
  try {
    return { text: await act(call, input, deps) }
  } catch (error) {
    if (error instanceof DesignRefusal)
      return { text: error.message, isError: true }
    throw error
  }
}
