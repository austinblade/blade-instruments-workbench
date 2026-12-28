import type { MarkdownIt } from "markdown-it"
import {
  defaultMarkdownParser,
  schema as commonmark,
  type MarkdownSerializerState,
  type ParseSpec,
} from "prosemirror-markdown"
import type { Node, NodeSpec } from "prosemirror-model"
import type { NodeViewConstructor } from "prosemirror-view"

/*
 * Lists as GitHub writes them: a bullet keeps the character it was written
 * with, and an item may be a task, whose `checked` is null if it isn't.
 */

const bullets = commonmark.spec.nodes.get("bullet_list")!
const numbers = commonmark.spec.nodes.get("ordered_list")!
const item = commonmark.spec.nodes.get("list_item")!

export const listNodes = {
  bullet_list: {
    ...bullets,
    attrs: { tight: { default: true }, bullet: { default: "-" } },
  },
  ordered_list: {
    ...numbers,
    attrs: { order: { default: 1 }, tight: { default: true } },
  },
  list_item: { ...item, attrs: { checked: { default: null } } },
} satisfies Record<string, NodeSpec>

const { bullet_list: bulletList } = defaultMarkdownParser.tokens

export const listTokens = {
  bullet_list: {
    block: "bullet_list",
    getAttrs: (token, tokens, i) => ({
      ...bulletList?.getAttrs?.(token, tokens, i),
      bullet: token.markup,
    }),
  },
  list_item: {
    block: "list_item",
    getAttrs: (token) => ({
      checked: (token.meta as { checked?: boolean } | null)?.checked ?? null,
    }),
  },
} satisfies Record<string, ParseSpec>

/** Read a list item's `[ ]` or `[x]` as its state, and not as its text. */
export function readTasks(tokenizer: MarkdownIt) {
  tokenizer.core.ruler.push("tasks", ({ tokens }) => {
    tokens.forEach((token, i) => {
      const inline = tokens[i + 2]
      if (token.type !== "list_item_open" || inline?.type !== "inline") return
      if (tokens[i + 1]?.type !== "paragraph_open") return
      const marker = /^\[([ xX])\](?:[\t ]+|$)/.exec(inline.content)
      const text = inline.children?.[0]
      // The source may read as a marker where a link or an escape doesn't.
      if (!marker || text?.type !== "text") return
      if (!text.content.startsWith(marker[0].trimEnd())) return
      token.meta = { checked: marker[1] !== " " }
      text.content = text.content.slice(marker[0].length)
      if (!text.content) inline.children?.shift()
    })
  })
}

/** Only an item that starts with a line of text can be a task. */
export const canBeTask = (node: Node) =>
  node.firstChild?.type.name === "paragraph"

export function writeListItem(state: MarkdownSerializerState, node: Node) {
  if (node.attrs.checked !== null && canBeTask(node))
    state.write(node.attrs.checked ? "[x] " : "[ ] ")
  state.renderContent(node)
}

/** Draws a task with a checkbox that ticks it, and any other item plainly. */
export const listItemView: NodeViewConstructor = (node, view, getPos) => {
  const dom = document.createElement("li")
  if (node.attrs.checked === null)
    return {
      dom,
      contentDOM: dom,
      update: (next) => next.type === node.type && next.attrs.checked === null,
    }
  // The checkbox stands where the bullet or the number does.
  dom.className = "before:hidden"
  const box = document.createElement("input")
  box.type = "checkbox"
  box.contentEditable = "false"
  box.className = "absolute top-1 left-0 size-4 accent-primary"
  const contentDOM = document.createElement("div")
  dom.append(box, contentDOM)
  const draw = (task: Node) => {
    box.checked = Boolean(task.attrs.checked)
    box.setAttribute("aria-label", task.firstChild?.textContent || "Task")
  }
  draw(node)
  box.addEventListener("change", () => {
    const pos = getPos()
    if (pos === undefined) return
    view.dispatch(view.state.tr.setNodeAttribute(pos, "checked", box.checked))
  })
  return {
    dom,
    contentDOM,
    update(next) {
      if (next.type !== node.type || next.attrs.checked === null) return false
      draw(next)
      return true
    },
    stopEvent: (event) => event.target === box,
    ignoreMutation: (mutation) =>
      mutation.type !== "selection" && !contentDOM.contains(mutation.target),
  }
}
