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
import { useHost, useSessions } from "@/modules/connection"
import { webExtensions } from "@/registry"

import { useCanvasView, type CanvasView } from "@/modules/workbench"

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
    return manifest.views.map((view) => (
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
  const id = `${extensionId}:${view.id}`
  const offered = useMemo<CanvasView>(
    () => ({
      id,
      label: view.label,
      icon: <FileTextIcon aria-hidden className="size-4" />,
      content: part.web.renderView(view.id, {
        sessionId,
        project,
        client,
        sendPrompt,
        opens,
        renderMarkdown,
      }),
    }),
    [
      client,
      id,
      opens,
      part,
      project,
      renderMarkdown,
      sendPrompt,
      sessionId,
      view,
    ]
  )
  useCanvasView(offered)
  const { show, layout } = useWorkbench()
  const shown = useRef<number>(0)
  useEffect(() => {
    if (
      !latestOpen ||
      latestOpen.seq <= shown.current ||
      !layout.right.includes(id)
    )
      return
    shown.current = latestOpen.seq
    show(id)
  }, [id, latestOpen, layout, show])
  return null
}
