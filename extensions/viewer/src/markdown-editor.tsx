import { baseKeymap } from "prosemirror-commands"
import { history, redo, undo } from "prosemirror-history"
import { keymap } from "prosemirror-keymap"
import type { Node } from "prosemirror-model"
import { EditorState } from "prosemirror-state"
import { EditorView } from "prosemirror-view"
import "prosemirror-view/style/prosemirror.css"
import { useEffect, useRef } from "react"
import { formats, listKeys } from "./markdown-commands.ts"
import { listItemView } from "./markdown-lists.ts"
import { tableKeys } from "./markdown-table-commands.ts"
import { readMarkdown } from "./markdown-source.ts"

interface ViewerMarkdownEditorProps {
  content: string
  onChange(content: string): void
  onNavigate(href: string): boolean
  /** Hear of the editor as it opens, on every change, and as it closes. */
  onEditing(editing: Editing | undefined): void
}

/** The open editor and its state now, for its controls. */
export type Editing = {
  readonly view: EditorView
  readonly state: EditorState
}

function linkTarget(event: Event) {
  if (!(event.target instanceof Element)) return null
  return (
    event.target
      .closest("a[data-markdown-href]:not([href])")
      ?.getAttribute("data-markdown-href") ?? null
  )
}

function projectLink(href: string) {
  return href && !/^(?:[a-z][\w+.-]*:|\/\/|#)|[\\\s\p{Cc}]/iu.test(href)
}

function reconcile(view: EditorView, next: Node) {
  const current = view.state.doc
  if (current.eq(next)) return
  // Compare whole blocks so that the new source ranges can be attached to
  // this document even when ProseMirror keeps the untouched nodes in place.
  let head = 0
  let from = 0
  while (
    head < Math.min(current.childCount, next.childCount) &&
    current.child(head).eq(next.child(head))
  ) {
    from += current.child(head++).nodeSize
  }
  let oldTail = current.childCount
  let newTail = next.childCount
  let to = current.content.size
  while (
    oldTail > head &&
    newTail > head &&
    current.child(oldTail - 1).eq(next.child(newTail - 1))
  ) {
    to -= current.child(--oldTail).nodeSize
    newTail--
  }
  const replacement = Array.from({ length: newTail - head }, (_, i) =>
    next.child(head + i)
  )
  view.updateState(
    view.state.apply(
      view.state.tr
        .replaceWith(from, to, replacement)
        .setMeta("addToHistory", false)
    )
  )
}

export function ViewerMarkdownEditor({
  content,
  onChange,
  onNavigate,
  onEditing,
}: ViewerMarkdownEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef({ content, onChange, onNavigate, onEditing })
  latest.current = { content, onChange, onNavigate, onEditing }
  const running = useRef<{
    view: EditorView
    projection: ReturnType<typeof readMarkdown>
    basis: Node
    lastContent: string
  } | null>(null)

  useEffect(() => {
    if (!host.current) return
    const initial = latest.current.content
    const projection = readMarkdown(initial)
    const navigate = (event: Event) => {
      const href = linkTarget(event)
      if (href === null) return false
      event.preventDefault()
      if (projectLink(href)) latest.current.onNavigate(href)
      return true
    }
    const view = new EditorView(host.current, {
      state: EditorState.create({
        doc: projection.doc,
        plugins: [
          history(),
          keymap({
            "Mod-z": undo,
            "Mod-y": redo,
            "Mod-Shift-z": redo,
            "Mod-b": formats.bold.run,
            "Mod-i": formats.italic.run,
          }),
          keymap(tableKeys),
          keymap(listKeys),
          keymap(baseKeymap),
        ],
      }),
      nodeViews: { list_item: listItemView },
      attributes: {
        class: "doc min-h-full focus:outline-none",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Markdown preview editor",
        "data-markdown": "",
      },
      handleDOMEvents: {
        click: (_, event) => navigate(event),
        keydown: (_, event) => event.key === "Enter" && navigate(event),
        paste: (editor, event) => {
          // Never hand untrusted clipboard HTML to even a detached DOM parser.
          event.preventDefault()
          const text = event.clipboardData?.getData("text/plain")
          if (text) editor.pasteText(text, event)
          return true
        },
        drop: (_, event) => {
          event.preventDefault()
          return true
        },
      },
      dispatchTransaction(transaction) {
        const editor = running.current
        if (!editor) return
        const next = view.state.apply(transaction)
        view.updateState(next)
        latest.current.onEditing({ view, state: next })
        if (!transaction.docChanged) return
        const text = editor.projection.write(next.doc, editor.basis)
        if (text !== editor.lastContent) {
          editor.lastContent = text
          latest.current.onChange(text)
        }
      },
    })
    running.current = {
      view,
      projection,
      basis: view.state.doc,
      lastContent: initial,
    }
    latest.current.onEditing({ view, state: view.state })
    return () => {
      running.current = null
      latest.current.onEditing(undefined)
      view.destroy()
    }
  }, [])

  useEffect(() => {
    const editor = running.current
    if (!editor || editor.lastContent === content) return
    const projection = readMarkdown(content)
    reconcile(editor.view, projection.doc)
    editor.projection = projection
    editor.basis = editor.view.state.doc
    editor.lastContent = content
    const { view } = editor
    latest.current.onEditing({ view, state: view.state })
  }, [content])

  return (
    <div
      ref={host}
      data-viewer-markdown
      className="min-h-0 flex-1 overflow-auto p-6"
    />
  )
}
