import { defaultKeymap, history, historyKeymap } from "@codemirror/commands"
import { html } from "@codemirror/lang-html"
import { markdown, markdownLanguage } from "@codemirror/lang-markdown"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import {
  Annotation,
  Compartment,
  EditorState,
  Text,
  Transaction,
} from "@codemirror/state"
import { EditorView, keymap, lineNumbers } from "@codemirror/view"
import { tags } from "@lezer/highlight"
import { useEffect, useRef } from "react"

interface ViewerSourceEditorProps {
  content: string
  kind: "markdown" | "html"
  onChange(content: string): void
}

const external = Annotation.define<boolean>()
const grammar = (kind: ViewerSourceEditorProps["kind"]) =>
  kind === "html" ? html() : markdown({ base: markdownLanguage })

const tone = HighlightStyle.define([
  { tag: [tags.heading, tags.strong], color: "var(--ink)", fontWeight: "500" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  {
    tag: [tags.url, tags.link, tags.tagName, tags.keyword],
    color: "var(--indigo)",
  },
  { tag: [tags.string, tags.monospace], color: "var(--straw)" },
  {
    tag: [tags.attributeName, tags.number, tags.atom],
    color: "var(--vermilion)",
  },
  {
    tag: [tags.meta, tags.list, tags.quote, tags.comment, tags.punctuation],
    color: "var(--graphite)",
  },
])

const theme = EditorView.theme({
  "&": {
    flex: "1",
    minHeight: "0",
    // Long lines scroll inside the editor rather than widening the Canvas.
    minWidth: "0",
    color: "var(--ink)",
    // The face and size come from the host's utilities: the type tokens are
    // inlined into them, so there is no `--font-mono` variable to read.
    fontSize: "inherit",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "inherit",
    lineHeight: "inherit",
    overflow: "auto",
  },
  ".cm-content": {
    caretColor: "var(--primary)",
    paddingBlock: "var(--space-4)",
  },
  ".cm-line": { paddingInline: "var(--space-3)" },
  ".cm-gutters": {
    background: "var(--paper)",
    borderColor: "var(--rule)",
    color: "var(--graphite)",
  },
  ".cm-lineNumbers .cm-gutterElement": { paddingInline: "var(--space-3)" },
  ".cm-content ::selection": { background: "var(--highlight)" },
})

function lineBreak(content: string) {
  const first = content.match(/\r\n|\r|\n/)?.[0]
  return first === "\r\n" && !/\r(?!\n)|(?<!\r)\n/.test(content)
    ? "\r\n"
    : first === "\r" && !content.includes("\n")
      ? "\r"
      : undefined
}

function syncSource(
  view: EditorView,
  content: string,
  lineSeparator: Compartment
) {
  const separator = lineBreak(content)
  const before = view.state.doc.toString()
  const after = content.replace(/\r\n?/g, "\n")
  // Dispatch only the changed span: the selection and undo stack map across
  // it instead of being reset (or shifted to the end of the file).
  let from = 0
  while (from < before.length && before[from] === after[from]) from++
  let to = before.length
  let end = after.length
  while (to > from && end > from && before[to - 1] === after[end - 1]) {
    to--
    end--
  }
  if (before === after && view.state.lineBreak === (separator ?? "\n")) return
  view.dispatch({
    changes: { from, to, insert: Text.of(after.slice(from, end).split("\n")) },
    effects: lineSeparator.reconfigure(
      separator ? EditorState.lineSeparator.of(separator) : []
    ),
    annotations: [external.of(true), Transaction.addToHistory.of(false)],
  })
}

export function ViewerSourceEditor({
  content,
  kind,
  onChange,
}: ViewerSourceEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const running = useRef<{
    view: EditorView
    language: Compartment
    lineSeparator: Compartment
  } | null>(null)
  const latest = useRef({ content, kind, onChange })
  latest.current = { content, kind, onChange }

  useEffect(() => {
    if (!host.current) return
    const language = new Compartment()
    const lineSeparator = new Compartment()
    const separator = lineBreak(latest.current.content)
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: latest.current.content,
        extensions: [
          lineSeparator.of(
            separator ? EditorState.lineSeparator.of(separator) : []
          ),
          language.of(grammar(latest.current.kind)),
          lineNumbers(),
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          theme,
          syntaxHighlighting(tone),
          EditorView.contentAttributes.of({
            "aria-label": "Source editor",
            spellcheck: "false",
          }),
          EditorView.updateListener.of((update) => {
            if (
              update.transactions.some(
                (tr) => tr.docChanged && !tr.annotation(external)
              )
            ) {
              latest.current.onChange(update.state.sliceDoc())
            }
          }),
        ],
      }),
    })
    running.current = { view, language, lineSeparator }
    return () => {
      running.current = null
      view.destroy()
    }
  }, [])

  useEffect(() => {
    const editor = running.current
    editor?.view.dispatch({
      effects: editor.language.reconfigure(grammar(kind)),
    })
  }, [kind])

  useEffect(() => {
    const editor = running.current
    if (editor) syncSource(editor.view, content, editor.lineSeparator)
  }, [content])

  return (
    <div
      ref={host}
      data-viewer-source
      className="flex min-h-0 min-w-0 flex-1 bg-paper-well font-mono text-code ligatures-none"
    />
  )
}
