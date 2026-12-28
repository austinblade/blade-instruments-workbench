import MarkdownIt from "markdown-it"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  MarkdownParser,
  MarkdownSerializer,
  schema as commonmark,
} from "prosemirror-markdown"
import { type Node, Schema } from "prosemirror-model"

import {
  listNodes,
  listTokens,
  readTasks,
  writeListItem,
} from "./markdown-lists.ts"
import { tableNodes, tableTokens, writeTable } from "./markdown-table.ts"

const heading = commonmark.spec.nodes.get("heading")!
const image = commonmark.spec.nodes.get("image")!
const link = commonmark.spec.marks.get("link")!

const schema = new Schema({
  nodes: commonmark.spec.nodes
    .update("bullet_list", listNodes.bullet_list)
    .update("ordered_list", listNodes.ordered_list)
    .update("list_item", listNodes.list_item)
    .update("heading", {
      ...heading,
      content: "inline*",
      toDOM(node) {
        const level = Number(node.attrs.level)
        const className =
          level === 1
            ? "text-heading font-medium"
            : level > 3
              ? "text-body font-medium"
              : null
        return [`h${level}`, { class: className }, 0]
      },
    })
    .update("image", {
      ...image,
      parseDOM: [],
      // Display the description without putting a fetchable URL in the DOM.
      toDOM: (node) => [
        "span",
        { role: "img", "aria-label": node.attrs.alt },
        node.attrs.alt || "[Image]",
      ],
    })
    .addToEnd("soft_break", {
      inline: true,
      group: "inline",
      selectable: false,
      // A code block's lines become a paragraph's, and back.
      linebreakReplacement: true,
      leafText: () => "\n",
      toDOM: () => ["span", " "],
    })
    .append(tableNodes)
    .addToEnd("raw_markdown", {
      content: "text*",
      group: "block",
      marks: "",
      code: true,
      defining: true,
      toDOM: () => [
        "pre",
        { "data-markdown-literal": "", "aria-label": "Literal Markdown" },
        0,
      ],
    }),
  marks: commonmark.spec.marks
    .addToEnd("strike", { toDOM: () => ["del", 0] })
    .update("link", {
      ...link,
      parseDOM: [],
      toDOM(mark) {
        const href = String(mark.attrs.href)
        const external = /^(?:https?:\/\/|mailto:)[^\s\\\p{Cc}]+$/iu.test(href)
        return [
          "a",
          {
            role: "link",
            tabindex: "0",
            "data-markdown-href": href,
            title: mark.attrs.title,
            ...(external && {
              href,
              target: "_blank",
              rel: "noopener noreferrer",
            }),
          },
          0,
        ]
      },
    }),
})

// Raw HTML is recognized only to delimit it. It never reaches a DOM parser.
const tokenizer = MarkdownIt("commonmark", { html: true }).enable([
  "table",
  "strikethrough",
])
readTasks(tokenizer)
const parser = new MarkdownParser(schema, tokenizer, {
  ...defaultMarkdownParser.tokens,
  ...tableTokens,
  ...listTokens,
  s: { mark: "strike" },
  softbreak: { node: "soft_break" },
})
const serializer = new MarkdownSerializer(
  {
    ...defaultMarkdownSerializer.nodes,
    list_item: writeListItem,
    table(state, node) {
      writeTable(state, node, (doc) => serializer.serialize(doc))
    },
    soft_break(state, _node, parent, index) {
      if (index > 0 && index < parent.childCount - 1) state.write("\n")
    },
    raw_markdown(state, node) {
      state.text(node.textContent, false)
      state.closeBlock(node)
    },
  },
  {
    ...defaultMarkdownSerializer.marks,
    strike: {
      open: "~~",
      close: "~~",
      mixable: true,
      expelEnclosingWhitespace: true,
    },
  }
)

function literal(source: string) {
  return schema.nodes.raw_markdown!.create(
    null,
    source ? schema.text(source) : null
  )
}

function block(source: string, environment: object): Node {
  const local: NonNullable<Parameters<typeof tokenizer.parse>[1]> = {}
  const tokens = tokenizer.parse(source, local)
  // A definition inside a list or quote doesn't have its own token. Keep the
  // enclosing block literal so editing its other text can't eat it. The
  // CommonMark model also can't represent rich image alt text.
  const richAlt = tokens.some((token) =>
    token.children?.some(
      (child) => child.type === "image" && (child.children?.length ?? 0) > 1
    )
  )
  if (local.references || richAlt || source.includes("\0"))
    return literal(source)
  try {
    const parsed = parser.parse(source, { ...environment })
    const node = parsed.firstChild
    if (
      node &&
      parsed.childCount === 1 &&
      parser.parse(serializer.serialize(parsed)).eq(parsed)
    )
      return node
  } catch {
    // HTML, tables and other constructs outside the editor's schema stay
    // editable as literal Markdown rather than being silently discarded.
  }
  return literal(source)
}

interface SourceBlock {
  from: number
  to: number
  node: Node
}

/** Project Markdown into Prose and keep the source spelling of intact blocks. */
export function readMarkdown(source: string) {
  const newline = source.match(/\r\n|\n|\r/)?.[0] ?? "\n"
  const lines = [
    0,
    ...Array.from(
      source.matchAll(/\r\n|\n|\r/g),
      (match) => match.index + match[0].length
    ),
  ]
  const blocks: SourceBlock[] = []
  const append = (from: number, to: number, parse: (text: string) => Node) => {
    const end =
      to - (source.slice(from, to).match(/(?:\r\n|\n|\r)$/)?.[0].length ?? 0)
    blocks.push({ from, to: end, node: parse(source.slice(from, end)) })
  }
  // Front matter is opaque to CommonMark and is not a heading or thematic break.
  const frontMatter =
    /^(---|\+\+\+)[ \t]*\r?\n[\s\S]*?^(?:\1)[ \t]*(?:\r?\n|$)/m.exec(source)
  const start = frontMatter?.index === 0 ? frontMatter[0].length : 0
  if (start) append(0, start, literal)
  const environment = {}
  const bodyLine = start ? lines.indexOf(start) : 0
  let endOfBlock = start
  const appendGap = (from: number, to: number) => {
    // Reference definitions and whitespace the tokenizer doesn't render still
    // belong to the document. Keep nonblank gaps in their own literal block.
    const gap = source.slice(from, to)
    const firstContent = gap.search(/^[^\S\r\n]*\S/m)
    if (firstContent >= 0) append(from + firstContent, to, literal)
  }
  for (const token of tokenizer.parse(source.slice(start), environment)) {
    if (token.level !== 0 || !token.map || token.type === "inline") continue
    const from = lines[bodyLine + token.map[0]] ?? start
    const to = lines[bodyLine + token.map[1]] ?? source.length
    appendGap(endOfBlock, from)
    append(from, to, (text) => block(text, environment))
    endOfBlock = to
  }
  appendGap(endOfBlock, source.length)

  if (!blocks.length)
    blocks.push({
      from: 0,
      to: source.length,
      node: schema.nodes.paragraph!.create(),
    })
  const doc = schema.topNodeType.create(
    null,
    blocks.map(({ node }) => node)
  )
  // Source ranges can also be attached to a reconciled, structurally equal
  // document, where ProseMirror has retained the old nodes outside the edit.
  const indices = new WeakMap<Node, Map<Node, number>>()
  const prefix = source.slice(0, blocks[0]!.from)
  const suffix = source.slice(blocks.at(-1)!.to)

  /**
   * What the source has after block `at`, if it still keeps `before` and
   * `after` apart. One line break does between a paragraph and a list, say,
   * but would run two paragraphs together.
   */
  const separator = (at: number, before: Node, after: Node) => {
    const [above, below] = [blocks[at]!, blocks[at + 1]!]
    const text = source.slice(above.to, below.from)
    const same =
      above.node.type === before.type && below.node.type === after.type
    return same || /(?:\r\n|\n|\r)[\t ]*(?:\r\n|\n|\r)/.test(text)
      ? text
      : undefined
  }

  return {
    doc,
    write(edited: Node, basis = doc): string {
      if (basis.eq(edited)) return source
      let index = indices.get(basis)
      if (!index) {
        index = new Map()
        const lookup = index
        basis.forEach((node, _, i) => lookup.set(node, i))
        indices.set(basis, index)
      }
      let output = prefix
      let previous: number | undefined
      edited.forEach((node, _, i) => {
        const original = index!.get(node)
        // An empty line to write on at the end isn't Markdown yet.
        const blank = !node.childCount && node.type.name === "paragraph"
        if (i && blank && i === edited.childCount - 1) return
        // Prefer the untouched next block's preceding separator. If only the
        // previous block is intact use its following separator instead.
        const neighbor =
          original !== undefined && original > 0
            ? original - 1
            : previous !== undefined && previous < blocks.length - 1
              ? previous
              : undefined
        if (i)
          output +=
            (neighbor !== undefined &&
              separator(neighbor, edited.child(i - 1), node)) ||
            newline + newline
        output +=
          original !== undefined
            ? source.slice(blocks[original]!.from, blocks[original]!.to)
            : node.type.name === "raw_markdown"
              ? node.textContent
              : serializer
                  .serialize(schema.topNodeType.create(null, node))
                  .replaceAll("\n", newline)
        previous = original
      })
      return output + suffix
    },
  }
}
