import {
  autoJoin,
  setBlockType,
  toggleMark,
  wrapIn,
} from "prosemirror-commands"
import type { MarkType, Node, NodeType, ResolvedPos } from "prosemirror-model"
import {
  liftListItem,
  sinkListItem,
  splitListItem,
  wrapInList,
} from "prosemirror-schema-list"
import type { Command, EditorState, Transaction } from "prosemirror-state"
import { liftTarget } from "prosemirror-transform"

import { canBeTask } from "./markdown-lists.ts"
import { addTable } from "./markdown-table-commands.ts"

/** What a control does, and whether the cursor is in its formatting. */
export type Format = {
  readonly run: Command
  readonly active: (state: EditorState) => boolean
}

const never = () => false
const nodes = (state: EditorState) => state.schema.nodes
const marks = (state: EditorState) => state.schema.marks

/** Markdown the Preview can't draw is edited as typed: no control applies. */
function inLiteral({ doc, selection }: EditorState) {
  let literal = false
  doc.nodesBetween(selection.from, selection.to, (node) => {
    literal ||= node.type.name === "raw_markdown"
  })
  return literal
}

const unlessLiteral =
  (command: Command): Command =>
  (state, dispatch, view) =>
    !inLiteral(state) && command(state, dispatch, view)

function ancestor($pos: ResolvedPos, type: NodeType) {
  for (let depth = $pos.depth; depth > 0; depth--)
    if ($pos.node(depth).type === type) return depth
  return undefined
}

// ---- Text ------------------------------------------------------------------

function hasMark({ doc, selection, storedMarks }: EditorState, type: MarkType) {
  const { empty, from, to, $from } = selection
  return empty
    ? Boolean(type.isInSet(storedMarks ?? $from.marks()))
    : doc.rangeHasMark(from, to, type)
}

const mark = (name: "strong" | "em" | "code"): Format => ({
  run: unlessLiteral((state, dispatch) =>
    toggleMark(marks(state)[name]!)(state, dispatch)
  ),
  active: (state) => hasMark(state, marks(state)[name]!),
})

/** The whole link the cursor is in, or the selection. */
function linkRange({ selection }: EditorState, link: MarkType) {
  const { $from, from, to, empty } = selection
  if (!empty) return { from, to }
  const parent = $from.parent
  let start = $from.index()
  if (!link.isInSet(parent.maybeChild(start)?.marks ?? [])) start--
  const href = link.isInSet(parent.maybeChild(start)?.marks ?? [])
  if (!href) return { from, to }
  let end = start + 1
  while (start > 0 && href.isInSet(parent.child(start - 1).marks)) start--
  while (end < parent.childCount && href.isInSet(parent.child(end).marks)) end++
  const at = (index: number) => $from.posAtIndex(index)
  return { from: at(start), to: at(end) }
}

export const removeLink: Command = (state, dispatch) => {
  const { link } = marks(state)
  const { from, to } = linkRange(state, link!)
  dispatch?.(state.tr.removeMark(from, to, link!))
  return true
}

/** Link the selection to `address`, or write the address as a link. */
export const linkTo =
  (address: string): Command =>
  (state, dispatch) => {
    // A space would end the address where Markdown reads it.
    const href = address.trim().replaceAll(/\s/g, "%20")
    if (!href) return false
    const { empty, from, to } = state.selection
    const link = marks(state).link!.create({ href })
    dispatch?.(
      empty
        ? state.tr.replaceSelectionWith(state.schema.text(href, [link]), false)
        : state.tr.addMark(from, to, link)
    )
    return true
  }

// ---- Blocks ----------------------------------------------------------------

/** The level of the heading the cursor is in; 0 for anything else. */
export function headingLevel({ selection }: EditorState) {
  const { parent } = selection.$from
  return parent.type.name === "heading" ? Number(parent.attrs.level) : 0
}

/** Make the selected blocks a heading of `level`, or with 0, text. */
export const setHeading = (level: number) =>
  unlessLiteral((state, dispatch) =>
    level
      ? setBlockType(nodes(state).heading!, { level })(state, dispatch)
      : setBlockType(nodes(state).paragraph!)(state, dispatch)
  )

const inCode = ({ selection }: EditorState) =>
  selection.$from.parent.type.name === "code_block"

/** Code can't hold a hard line break, only the end of a line. */
function plainBreaks(state: EditorState, tr: Transaction) {
  const { hard_break: hard, soft_break: soft } = nodes(state)
  const { $from, $to } = state.selection
  state.doc.nodesBetween($from.start(), $to.end(), (node, pos) => {
    if (node.type === hard) tr.replaceWith(pos, pos + 1, soft!.create())
  })
  return tr
}

const toggleCode: Command = (state, dispatch) => {
  const { code_block: code, paragraph } = nodes(state)
  if (inCode(state)) return setBlockType(paragraph!)(state, dispatch)
  if (!setBlockType(code!)(state)) return false
  const { from, to } = state.selection
  dispatch?.(plainBreaks(state, state.tr).setBlockType(from, to, code!))
  return true
}

const toggleQuote: Command = (state, dispatch) => {
  const quote = nodes(state).blockquote!
  const { $from, $to } = state.selection
  if (ancestor($from, quote) === undefined)
    return wrapIn(quote)(state, dispatch)
  const range = $from.blockRange($to, (node) => node.type === quote)
  const target = range && liftTarget(range)
  if (!range || target === null || target === undefined) return false
  dispatch?.(state.tr.lift(range, target).scrollIntoView())
  return true
}

// ---- Lists -----------------------------------------------------------------

type ListKind = "bulleted" | "numbered" | "task"

/** The innermost list around the selection, and the item it starts in. */
function listAt({ selection }: EditorState) {
  const { $from, $to } = selection
  const range = $from.blockRange(
    $to,
    (node) => node.firstChild?.type.name === "list_item"
  )
  if (!range) return undefined
  const item = range.parent.child(range.startIndex)
  const numbered = range.parent.type.name === "ordered_list"
  const kind: ListKind = numbered
    ? "numbered"
    : item.attrs.checked === null
      ? "bulleted"
      : "task"
  return { kind, list: range.parent, pos: $from.before(range.depth) }
}

/** Give a list's items the state that `kind` has: a box to tick, or none. */
function setTasks(tr: Transaction, pos: number, list: Node, kind: ListKind) {
  list.forEach((item, offset) => {
    const checked =
      kind === "task" && canBeTask(item) ? Boolean(item.attrs.checked) : null
    if (item.attrs.checked !== checked)
      tr.setNodeAttribute(pos + 1 + offset, "checked", checked)
  })
}

function toggleList(kind: ListKind): Command {
  return (state, dispatch) => {
    const { bullet_list, ordered_list, list_item } = nodes(state)
    const type = kind === "numbered" ? ordered_list! : bullet_list!
    const at = listAt(state)
    if (at?.kind === kind) return liftListItem(list_item!)(state, dispatch)
    if (at) {
      const { tight } = at.list.attrs
      const tr = state.tr
      if (at.list.type !== type) tr.setNodeMarkup(at.pos, type, { tight })
      setTasks(tr, at.pos, at.list, kind)
      dispatch?.(tr)
      return true
    }
    return wrapInList(type)(
      state,
      dispatch &&
        ((tr) => {
          const made = listAt(state.apply(tr))
          if (made && kind === "task") setTasks(tr, made.pos, made.list, kind)
          dispatch(tr)
        })
    )
  }
}

// Two lists of one type with nothing between them read as one.
const list = (kind: ListKind): Format => ({
  run: unlessLiteral(
    autoJoin(toggleList(kind), ["bullet_list", "ordered_list"])
  ),
  active: (state) => listAt(state)?.kind === kind,
})

const indent: Command = (state, dispatch) =>
  sinkListItem(nodes(state).list_item!)(state, dispatch)
const outdent: Command = (state, dispatch) =>
  liftListItem(nodes(state).list_item!)(state, dispatch)

/** Enter in a list starts the next item: a task's, not yet done. */
const nextItem: Command = (state, dispatch) => {
  const task = listAt(state)?.kind === "task"
  return splitListItem(
    nodes(state).list_item!,
    task ? { checked: false } : undefined
  )(state, dispatch)
}

export const listKeys: Record<string, Command> = {
  Enter: nextItem,
  Tab: indent,
  "Shift-Tab": outdent,
}

export const formats = {
  bold: mark("strong"),
  italic: mark("em"),
  quote: {
    run: unlessLiteral(toggleQuote),
    active: (state) =>
      ancestor(state.selection.$from, nodes(state).blockquote!) !== undefined,
  },
  inlineCode: mark("code"),
  codeBlock: { run: unlessLiteral(toggleCode), active: inCode },
  // Only takes a link away: making one needs an address, which `linkTo` has.
  link: {
    run: unlessLiteral((state, dispatch) =>
      hasMark(state, marks(state).link!)
        ? removeLink(state, dispatch)
        : toggleMark(marks(state).link!, { href: "" })(state)
    ),
    active: (state) => hasMark(state, marks(state).link!),
  },
  bulletedList: list("bulleted"),
  numberedList: list("numbered"),
  taskList: list("task"),
  outdent: { run: unlessLiteral(outdent), active: never },
  indent: { run: unlessLiteral(indent), active: never },
  table: { run: unlessLiteral(addTable), active: never },
} satisfies Record<string, Format>
