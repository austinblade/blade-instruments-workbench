import { useState, type ReactNode } from "react"
import { Code, Eye, FileText, Pencil } from "lucide-react"

import type {
  ExtensionWebPart,
  ExtensionWebViewProps,
} from "@workbench/extension-api"

import type { Document } from "./autosave.ts"
import { closeDocument, pathOf, useDocument } from "./document.ts"
import { FormattingControls } from "./formatting-controls.tsx"
import { resolveRelativeLink } from "./links.ts"
import { VIEWER_EXTENSION_ID, VIEWER_VIEW_ID } from "./manifest.ts"
import { ViewerMarkdownEditor, type Editing } from "./markdown-editor.tsx"
import { SandboxedFrame } from "./sandboxed-frame.tsx"
import { ViewerSourceEditor } from "./source-editor.tsx"
import { DocumentSymbol } from "./symbols.tsx"

type ViewMode = "preview" | "source"
type Draft = ReturnType<typeof useDocument>["draft"]

/** Where the document is, and whether it is saved, along its foot. */
function PathFooter({
  doc,
  draft,
}: {
  readonly doc: Document
  readonly draft: Draft
}) {
  const unsaved = draft?.state === "conflict" || draft?.state === "error"
  return (
    <footer className="flex h-8 shrink-0 items-center gap-2 border-t border-rule px-3 text-xs text-graphite">
      <span className="min-w-0 truncate" title={doc.path}>
        {doc.source === "artifact" ? doc.title : doc.path}
      </span>
      {doc.source === "artifact" && (
        <span className="border border-rule px-1 font-mono text-pixel-label">
          artifact
        </span>
      )}
      {!unsaved && (
        <span role="status" className="ml-auto shrink-0">
          {draft ? "Saving…" : "Saved"}
        </span>
      )}
    </footer>
  )
}

function ModeSwitch({
  kind,
  mode,
  onMode,
}: {
  readonly kind: Document["kind"]
  readonly mode: ViewMode
  readonly onMode: (mode: ViewMode) => void
}) {
  const option = (value: ViewMode, label: string, icon: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={mode === value}
      title={label}
      onClick={() => onMode(value)}
      className="flex h-6 w-7 items-center justify-center text-graphite hover:text-ink aria-pressed:bg-paper-well aria-pressed:text-ink [&_svg]:size-4"
    >
      {icon}
    </button>
  )
  return (
    <div
      role="group"
      aria-label="View mode"
      className="flex shrink-0 border border-rule"
    >
      {/* Markdown is written in its Preview; HTML is only seen there. */}
      {option("preview", "Preview", kind === "html" ? <Eye /> : <Pencil />)}
      {option("source", "Source", <Code />)}
    </div>
  )
}

/** Why the draft isn't saved, and the way out. */
function Unsaved({
  draft,
  retry,
  loadDisk,
}: Pick<ReturnType<typeof useDocument>, "draft" | "retry" | "loadDisk">) {
  if (draft?.state === "conflict")
    return (
      <Notice role="status" action="Load disk version" onAction={loadDisk}>
        The file changed on disk. Your edits are still here.
      </Notice>
    )
  if (draft?.state === "error")
    return (
      <Notice role="status" action="Retry" onAction={retry}>
        Not saved. {draft.error}
      </Notice>
    )
  return null
}

function Notice({
  role,
  action,
  onAction,
  children,
}: {
  readonly role: "status" | "alert"
  readonly action: string
  readonly onAction: () => void
  readonly children: ReactNode
}) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-2 border-b border-rule px-3 py-1 text-xs">
      <span role={role} className="min-w-0 text-vermilion">
        {children}
      </span>
      <button
        type="button"
        className="shrink-0 text-ink underline"
        onClick={onAction}
      >
        {action}
      </button>
    </div>
  )
}

function NoDocument() {
  return (
    <div
      data-viewer-empty
      className="flex h-full flex-col items-center justify-center gap-2 bg-paper p-6 text-center text-graphite"
    >
      <FileText aria-hidden className="size-4 text-graphite" />
      <p className="text-small font-medium text-ink">No document open</p>
      <p className="max-w-64 text-xs text-graphite">
        Ask the Agent to open a markdown or HTML file, and it will appear here
        live as it changes.
      </p>
    </div>
  )
}

function DocumentView({
  path,
  ...props
}: ExtensionWebViewProps & { readonly path: string }) {
  const [mode, setMode] = useState<ViewMode>("preview")
  const [editing, setEditing] = useState<Editing>()
  const { doc, draft, edit, error, dismissError, readAgain, retry, loadDisk } =
    useDocument(props, path)

  if (!doc)
    return (
      <div className="flex h-full flex-col bg-paper">
        {error && (
          <Notice role="alert" action="Try again" onAction={readAgain}>
            {error}
          </Notice>
        )}
      </div>
    )

  return (
    <div
      data-viewer
      data-viewer-doc={doc.path}
      data-viewer-mode={mode}
      className="flex h-full min-h-0 min-w-0 flex-col bg-paper"
    >
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-rule px-2">
        <ModeSwitch kind={doc.kind} mode={mode} onMode={setMode} />
        {editing && <FormattingControls editing={editing} />}
      </div>
      {error && (
        <Notice role="alert" action="Dismiss" onAction={dismissError}>
          {error}
        </Notice>
      )}
      <Unsaved draft={draft} retry={retry} loadDisk={loadDisk} />
      {mode === "source" ? (
        <ViewerSourceEditor
          content={doc.content}
          kind={doc.kind}
          onChange={edit}
        />
      ) : doc.kind === "html" ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <SandboxedFrame doc={doc} />
        </div>
      ) : (
        <ViewerMarkdownEditor
          content={doc.content}
          onChange={edit}
          onEditing={setEditing}
          onNavigate={(href) => {
            const target = resolveRelativeLink(doc.path, href)
            if (target) props.openDocument(target)
            return target !== null
          }}
        />
      )}
      <PathFooter doc={doc} draft={draft} />
    </div>
  )
}

export const viewerWebExtension: ExtensionWebPart = {
  id: VIEWER_EXTENSION_ID,
  documents: {
    asked: pathOf,
    icon: (path) => <DocumentSymbol path={path} />,
    close: closeDocument,
  },
  renderView(viewId, props) {
    if (viewId !== VIEWER_VIEW_ID) return null
    return props.document === undefined ? (
      <NoDocument />
    ) : (
      <DocumentView {...props} path={props.document} />
    )
  },
}
