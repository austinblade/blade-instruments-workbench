import type { MarkdownSerializerState, ParseSpec } from "prosemirror-markdown"
import type { Node, NodeSpec } from "prosemirror-model"

function cell(tag: "td" | "th"): NodeSpec {
  return {
    content: "inline*",
    attrs: { align: { default: null } },
    toDOM(node) {
      const align = node.attrs.align as string | null
      return [tag, align ? { style: `text-align: ${align}` } : {}, 0]
    },
  }
}

export const tableNodes = {
  table: {
    content: "table_row+",
    group: "block",
    isolating: true,
    // Its own scroller, so a wide table never widens the document.
    toDOM: () => ["div", { class: "overflow-x-auto" }, ["table", ["tbody", 0]]],
  },
  table_row: {
    content: "(table_header | table_cell)+",
    toDOM: () => ["tr", 0],
  },
  table_header: cell("th"),
  table_cell: cell("td"),
} satisfies Record<string, NodeSpec>

function getAlignment(
  token: Parameters<NonNullable<ParseSpec["getAttrs"]>>[0]
) {
  const align = /text-align:(left|center|right)$/.exec(
    String(token.attrGet("style") ?? "")
  )?.[1]
  return { align: align ?? null }
}

export const tableTokens = {
  table: { block: "table" },
  thead: { ignore: true },
  tbody: { ignore: true },
  tr: { block: "table_row" },
  th: { block: "table_header", getAttrs: getAlignment },
  td: { block: "table_cell", getAttrs: getAlignment },
} satisfies Record<string, ParseSpec>

export function writeTable(
  state: MarkdownSerializerState,
  table: Node,
  serialize: (doc: Node) => string
) {
  table.forEach((row, _, index) => {
    if (index > 0) state.ensureNewLine()
    state.write("|")
    row.forEach((cell) => {
      const schema = cell.type.schema
      const paragraph = schema.nodes.paragraph!.create(null, cell.content)
      const inline = serialize(schema.topNodeType.create(null, paragraph))
      state.write(` ${inline.replaceAll("|", "\\|").replace(/\r?\n/g, " ")} |`)
    })
    if (index === 0) {
      state.ensureNewLine()
      const align: Record<string, string> = {
        left: ":---",
        right: "---:",
        center: ":---:",
      }
      state.write("|")
      row.forEach((cell) =>
        state.write(` ${align[cell.attrs.align as string] ?? "---"} |`)
      )
    }
  })
  state.closeBlock(table)
}
