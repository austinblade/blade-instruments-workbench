import { FileTextIcon } from "lucide-react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react"
import type {
  ExtensionWebClient,
  ExtensionWebViewProps,
} from "@workbench/extension-api"

import { useWorkbench } from "@/components/ui/workbench"
import { desktop } from "@/lib/desktop"
import { useHost, useSessions } from "@/modules/connection"
import { reachComposer } from "@/modules/conversation"
import { webExtensions } from "@/registry"

import { useCanvasView, type CanvasView } from "@/modules/workbench"

import { documentNames } from "./document-names"
import { documentTab, useOpenDocuments } from "./open-documents"
import { sessionPage } from "./session-page"

type Part = (typeof webExtensions)[number]

export function ExtensionViews({
  sessionId,
  renderMarkdown,
}: {
  sessionId: string
  renderMarkdown: ExtensionWebViewProps["renderMarkdown"]
}) {
  const session = useSessions().find((s) => s.id === sessionId)
  if (!session) return null
  return webExtensions.flatMap((part) => {
    const { manifest } = part
    const enabled =
      session.enabledExtensions?.includes(manifest.id) ??
      manifest.enabledByDefault
    if (!enabled) return []
    // A View that needs Desktop isn't offered in a browser (adr/0002).
    const views = manifest.views.filter((v) => !v.needs || desktop()?.[v.needs])
    return views.map((view) => (
      <ExtensionView
        key={`${sessionId}:${manifest.id}:${view.id}`}
        part={part}
        view={view}
        sessionId={sessionId}
        project={session.project}
        renderMarkdown={renderMarkdown}
      />
    ))
  })
}

function ExtensionView({
  part,
  view,
  sessionId,
  project,
  renderMarkdown,
}: {
  part: Part
  view: Part["manifest"]["views"][number]
  sessionId: string
  project: string
  renderMarkdown: ExtensionWebViewProps["renderMarkdown"]
}) {
  const host = useHost()
  const extensionId = part.manifest.id
  const opens = useSyncExternalStore(
    (changed) => host.onViewOpened(changed),
    () => host.viewOpensFor(sessionId, extensionId, view.id)
  )
  const latestOpen = opens.at(-1)
  const client = useMemo<ExtensionWebClient>(
    () => ({
      request: <T,>(action: string, payload?: unknown) =>
        host.extensionRequest(
          sessionId,
          extensionId,
          action,
          payload
        ) as Promise<T>,
      onReconnect: (reload) => {
        let last = host.status
        return host.subscribe(() => {
          const before = last
          last = host.status
          if (before === "lost" && last === "open") reload()
        })
      },
      subscribe: (listener) =>
        host.onExtensionEvent((message) => {
          if (
            message.sessionId === sessionId &&
            message.extensionId === extensionId
          )
            listener(message.event, message.payload)
        }),
    }),
    [host, extensionId, sessionId]
  )
  const sendPrompt = useCallback(
    (text: string) => host.prompt(sessionId, text, "queue"),
    [host, sessionId]
  )
  const attach = useCallback(
    (files: readonly File[]) => reachComposer(sessionId)?.attach([...files]),
    [sessionId]
  )
  const stopRun = useCallback(
    async () => void (await reachComposer(sessionId)?.stop()),
    [sessionId]
  )
  const page = useMemo(() => {
    const browser = view.needs === "browser" && desktop()?.browser
    return browser ? sessionPage(browser, sessionId) : undefined
  }, [view, sessionId])
  const id = `${extensionId}:${view.id}`
  const { documents } = part.web
  const { paths, openDocument } = useOpenDocuments(
    sessionId,
    id,
    opens,
    documents
  )
  const props = useMemo<ExtensionWebViewProps>(
    () => ({
      sessionId,
      project,
      client,
      sendPrompt,
      attach,
      stopRun,
      page,
      opens,
      openDocument,
      renderMarkdown,
    }),
    [
      attach,
      client,
      openDocument,
      opens,
      page,
      project,
      renderMarkdown,
      sendPrompt,
      sessionId,
      stopRun,
    ]
  )
  const offered = useMemo<CanvasView>(
    () => ({
      id,
      label: view.label,
      icon: part.web.icon ?? <FileTextIcon aria-hidden className="size-4" />,
      content: part.web.renderView(view.id, props),
    }),
    [id, part, props, view]
  )
  // Its documents' Tabs stand for the View while any is open.
  useCanvasView(paths.length ? null : offered)
  const { show, layout } = useWorkbench()
  const shown = useRef<number>(0)
  useEffect(() => {
    if (
      !latestOpen ||
      documents?.asked(latestOpen.payload) !== undefined ||
      latestOpen.seq <= shown.current ||
      !layout.right.includes(id)
    )
      return
    shown.current = latestOpen.seq
    show(id)
  }, [documents, id, latestOpen, layout, show])
  const names = documentNames(paths)
  return paths.map((path, i) => (
    <DocumentTab
      key={path}
      id={documentTab(id, path)}
      path={path}
      label={names[i] ?? path}
      part={part}
      viewId={view.id}
      props={props}
    />
  ))
}

/** Offers one document to the Canvas, as a View of its own. */
function DocumentTab({
  id,
  path,
  label,
  part,
  viewId,
  props,
}: {
  id: string
  path: string
  label: string
  part: Part
  viewId: string
  props: ExtensionWebViewProps
}) {
  const content = useMemo(
    () => part.web.renderView(viewId, { ...props, document: path }),
    [part, path, props, viewId]
  )
  const { sessionId } = props
  useCanvasView(
    useMemo<CanvasView>(
      () => ({
        id,
        label,
        icon: part.web.documents?.icon(path),
        content,
        close: () => part.web.documents?.close(path, sessionId) ?? true,
      }),
      [content, id, label, part, path, sessionId]
    )
  )
  return null
}
