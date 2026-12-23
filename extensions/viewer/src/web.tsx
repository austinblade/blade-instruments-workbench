import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { FileText, X } from "lucide-react"

import type {
  ExtensionWebPart,
  ExtensionWebViewProps,
} from "@workbench/extension-api"

import { useDocuments, type ViewerDocument } from "./documents.ts"
import { buildSandboxedHtml, type FrameTheme } from "./frame.ts"
import { VIEWER_EXTENSION_ID, VIEWER_VIEW_ID } from "./manifest.ts"
import { ViewerMarkdownEditor } from "./markdown-editor.tsx"
import { ViewerSourceEditor } from "./source-editor.tsx"

type ViewMode = "preview" | "source"

const THEME_VARS = [
  "--paper",
  "--paper-well",
  "--ink",
  "--graphite",
  "--faint",
  "--rule",
  "--vermilion",
  "--celadon",
  "--straw",
  "--background",
  "--foreground",
  "--card",
  "--card-foreground",
  "--muted",
  "--muted-foreground",
  "--border",
  "--primary",
  "--primary-foreground",
  "--destructive",
] as const

/**
 * The faces as the page resolves them. The font tokens are inlined into
 * their utilities, so no `--font-*` variable exists to copy.
 */
function readFonts(): Record<string, string> {
  const probe = document.createElement("span")
  probe.className = "font-mono"
  probe.hidden = true
  document.body.append(probe)
  const mono = getComputedStyle(probe).fontFamily
  probe.remove()
  return {
    "--font-sans": getComputedStyle(document.body).fontFamily,
    "--font-mono": mono,
  }
}

function readFrameTheme(): FrameTheme {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const vars: Record<string, string> = {}
  for (const [name, val] of [
    ...THEME_VARS.map((name) => [name, style.getPropertyValue(name)] as const),
    ...Object.entries(readFonts()),
  ]) {
    if (val.trim()) vars[name] = val.trim()
  }
  return { dark: root.classList.contains("dark"), vars }
}

function resolveRelativeLink(currentPath: string, href: string): string | null {
  if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(href)) return null
  let clean: string
  try {
    clean = decodeURIComponent(href.split(/[?#]/, 1)[0] ?? "")
  } catch {
    return null
  }
  if (!/\.(md|markdown|html|htm)$/i.test(clean)) return null
  if (clean.startsWith("/")) return clean
  const baseParts = currentPath.split("/").slice(0, -1)
  for (const seg of clean.split("/")) {
    if (seg && seg !== ".") baseParts.push(seg)
  }
  return baseParts.join("/")
}

function SandboxedFrame({ doc }: { readonly doc: ViewerDocument }) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [initialTheme] = useState<FrameTheme>(() => readFrameTheme())
  const srcDoc = useMemo(
    () => buildSandboxedHtml(doc.content, initialTheme),
    [doc.content, initialTheme]
  )

  const sync = useCallback(() => {
    const theme = readFrameTheme()
    frameRef.current?.contentWindow?.postMessage(
      { type: "workbench:theme", dark: theme.dark, vars: theme.vars },
      "*"
    )
  }, [])
  useEffect(() => {
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })
    return () => observer.disconnect()
  }, [sync])

  return (
    <iframe
      ref={frameRef}
      title={doc.title}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      onLoad={sync}
      srcDoc={srcDoc}
      data-viewer-frame={doc.path}
      className="h-full w-full border-0 bg-paper"
    />
  )
}

function ViewerSubStrip({
  docs,
  activePath,
  mode,
  onSelect,
  onClose,
  onMode,
}: {
  readonly docs: readonly ViewerDocument[]
  readonly activePath: string
  readonly mode: ViewMode
  readonly onSelect: (path: string) => void
  readonly onClose: (path: string) => void
  readonly onMode: (mode: ViewMode) => void
}) {
  return (
    <div
      data-viewer-strip
      className="flex h-8 shrink-0 items-stretch gap-1 border-b border-rule bg-paper px-2"
    >
      <div
        role="tablist"
        aria-label="Open documents"
        className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto"
      >
        {docs.map((doc) => {
          const active = doc.requestPath === activePath
          return (
            <div
              key={doc.requestPath}
              className={
                active
                  ? "flex shrink-0 items-center gap-1 bg-paper-well px-2 text-xs font-medium text-ink"
                  : "flex shrink-0 items-center gap-1 px-2 text-xs text-graphite hover:text-ink"
              }
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelect(doc.requestPath)}
                className="flex items-center gap-1 truncate"
                title={doc.path}
              >
                <span>{doc.title}</span>
                {doc.source === "artifact" && (
                  <span className="border border-rule px-1 font-mono text-pixel-label text-graphite">
                    artifact
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label={`Close ${doc.title}`}
                onClick={() => onClose(doc.requestPath)}
                className="text-graphite hover:text-ink"
              >
                <X className="size-3" />
              </button>
            </div>
          )
        })}
      </div>
      <div
        role="group"
        aria-label="View mode"
        className="flex shrink-0 items-center self-center border border-rule"
      >
        {(["preview", "source"] as const).map((value) => {
          const selected = mode === value
          const label = value === "preview" ? "Preview" : "Source"
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => onMode(value)}
              className={
                selected
                  ? "h-6 bg-paper-well px-2 text-xs font-medium text-ink"
                  : "h-6 px-2 text-xs text-graphite hover:text-ink"
              }
            >
              {label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function SaveStatus({
  draft,
  retry,
  loadDisk,
}: Pick<ReturnType<typeof useDocuments>, "draft" | "retry" | "loadDisk">) {
  if (draft?.state === "conflict") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-rule bg-paper px-3 py-1 text-xs">
        <span role="status" className="text-vermilion">
          The file changed on disk. Your edits are still here.
        </span>
        <button type="button" className="text-ink underline" onClick={loadDisk}>
          Load disk version
        </button>
      </div>
    )
  }
  if (draft?.state === "error") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-rule bg-paper px-3 py-1 text-xs">
        <span role="status" className="text-vermilion">
          Not saved. {draft.error}
        </span>
        <button type="button" className="text-ink underline" onClick={retry}>
          Retry
        </button>
      </div>
    )
  }
  return (
    <div
      role="status"
      className="border-b border-rule bg-paper px-3 py-1 text-xs text-graphite"
    >
      {draft ? "Saving…" : "Saved"}
    </div>
  )
}

function ReadError({
  error,
  onDismiss,
}: {
  readonly error: string
  readonly onDismiss: () => void
}) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-2 border-b border-rule bg-paper px-3 py-1 text-xs text-vermilion"
    >
      <span className="min-w-0">{error}</span>
      <button
        type="button"
        className="shrink-0 text-ink underline"
        onClick={onDismiss}
      >
        Dismiss
      </button>
    </div>
  )
}

function ViewerView(props: ExtensionWebViewProps) {
  const [mode, setMode] = useState<ViewMode>("preview")
  const {
    docs,
    active,
    draft,
    edit,
    retry,
    loadDisk,
    error,
    dismissError,
    open,
    select,
    close,
  } = useDocuments(props)

  if (!active) {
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
        {error && (
          <p role="alert" className="text-xs text-vermilion">
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div
      data-viewer
      data-viewer-doc={active.path}
      data-viewer-mode={mode}
      className="flex h-full min-h-0 min-w-0 flex-col bg-paper"
    >
      <ViewerSubStrip
        docs={docs}
        activePath={active.requestPath}
        mode={mode}
        onSelect={select}
        onClose={close}
        onMode={setMode}
      />
      {error && <ReadError error={error} onDismiss={dismissError} />}
      <SaveStatus draft={draft} retry={retry} loadDisk={loadDisk} />
      {mode === "source" ? (
        <ViewerSourceEditor
          key={active.requestPath}
          content={active.content}
          kind={active.kind}
          onChange={edit}
        />
      ) : active.kind === "html" ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <SandboxedFrame doc={active} />
        </div>
      ) : (
        <ViewerMarkdownEditor
          key={active.requestPath}
          content={active.content}
          onChange={edit}
          onNavigate={(href) => {
            const target = resolveRelativeLink(active.path, href)
            if (target) open(target)
            return target !== null
          }}
        />
      )}
    </div>
  )
}

export const viewerWebExtension: ExtensionWebPart = {
  id: VIEWER_EXTENSION_ID,
  renderView(viewId, props) {
    if (viewId !== VIEWER_VIEW_ID) return null
    return <ViewerView {...props} />
  },
}
