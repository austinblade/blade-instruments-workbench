import type { Node, ResolvedPos } from "prosemirror-model"
import { TextSelection, type Command } from "prosemirror-state"

const COLUMNS = 3

/** Where the cursor is in a table, if it is in one. */
function cellAt($pos: ResolvedPos) {
  if ($pos.depth < 3 || $pos.node(-1).type.name !== "table_row")
    return undefined
  return {
    table: $pos.node(-2),
    start: $pos.start(-2),
    row: $pos.index(-2),
    column: $pos.index(-1),
  }
}

/** Where the text of a table's cell starts, from the table's own start. */
function cellStart(table: Node, row: number, column: number) {
  let pos = 0
  for (let i = 0; i < row; i++) pos += table.child(i).nodeSize
  const cells = table.child(row)
  for (let i = 0; i < Math.min(column, cells.childCount - 1); i++)
    pos += cells.child(i).nodeSize
  return pos + 2
}

/**
 * Add a table under the block the cursor is in, or in the place of an empty
 * one, with its first heading selected to write over.
 */
export const addTable: Command = (state, dispatch) => {
  const { $from } = state.selection
  if ($from.depth < 1 || cellAt($from)) return false
  if (!dispatch) return true
  const { table, table_row, table_header, table_cell, paragraph } =
    state.schema.nodes
  const cells = (make: (column: number) => Node) =>
    table_row!.create(
      null,
      Array.from({ length: COLUMNS }, (_, i) => make(i + 1))
    )
  const blank = () => cells(() => table_cell!.create())
  const added = table!.create(null, [
    cells((n) => table_header!.create(null, state.schema.text(`Column ${n}`))),
    blank(),
    blank(),
  ])
  const top = $from.node(1)
  const empty = top.type === paragraph && top.content.size === 0
  const at = empty ? $from.before(1) : $from.after(1)
  // Leave a line to go on writing on, if the table would end the document.
  const last = $from.after(1) === state.doc.content.size
  const tr = state.tr.replaceWith(
    at,
    $from.after(1),
    last ? [added, paragraph!.create()] : added
  )
  const heading = at + 1 + cellStart(added, 0, 0)
  const size = added.firstChild!.firstChild!.content.size
  tr.setSelection(TextSelection.create(tr.doc, heading, heading + size))
  dispatch(tr.scrollIntoView())
  return true
}

/** Go to a cell, adding a row if it is past the last one. */
function goTo(
  find: (at: NonNullable<ReturnType<typeof cellAt>>) => [number, number]
): Command {
  return (state, dispatch) => {
    const at = cellAt(state.selection.$from)
    if (!at) return false
    const [row, column] = find(at)
    if (row < 0) return false
    const tr = state.tr
    let { table } = at
    if (row >= table.childCount) {
      const { table_row, table_cell } = state.schema.nodes
      const aligned: Node[] = []
      table.firstChild!.forEach((cell) => {
        aligned.push(table_cell!.create({ align: cell.attrs.align }))
      })
      const added = table_row!.create(null, aligned)
      tr.insert(at.start + table.content.size, added)
      table = table.copy(table.content.addToEnd(added))
    }
    const pos = at.start + cellStart(table, row, column)
    const { size } = table.child(row).child(column).content
    tr.setSelection(TextSelection.create(tr.doc, pos, pos + size))
    dispatch?.(tr.scrollIntoView())
    return true
  }
}

/** Enter goes down a table, and Tab along it; both add a row at its end. */
export const tableKeys: Record<string, Command> = {
  Enter: goTo(({ row, column }) => [row + 1, column]),
  Tab: goTo(({ table, row, column }) =>
    column + 1 < table.child(row).childCount ? [row, column + 1] : [row + 1, 0]
  ),
  "Shift-Tab": goTo(({ table, row, column }) =>
    column > 0
      ? [row, column - 1]
      : [row - 1, (table.maybeChild(row - 1)?.childCount ?? 1) - 1]
  ),
}
