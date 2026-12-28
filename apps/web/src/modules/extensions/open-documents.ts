import type {
  ExtensionDocuments,
  ExtensionWebViewProps,
} from "@workbench/extension-api"
import { useCallback, useEffect, useRef, useState } from "react"

import { useWorkbench } from "@/components/ui/workbench"
import { useHost } from "@/modules/connection"
import { useCanvasTabs } from "@/modules/workbench"

/** The Canvas id of a document's Tab: its View's, then its path. */
export const documentTab = (viewId: string, path: string) => `${viewId}:${path}`

/**
 * The last request acted on for each Session's View, by Host Client. A
 * Session's Document mounts afresh each time it is shown, and would open
 * again what the person has since closed.
 */
const handled = new WeakMap<object, Map<string, number>>()

function handledBy(host: object) {
  const known = handled.get(host) ?? new Map<string, number>()
  handled.set(host, known)
  return known
}

/**
 * The documents a View has open, each in a Tab of its own. The Canvas's
 * remembered Tabs are the only list of them, so a reload brings them back.
 */
export function useOpenDocuments(
  sessionId: string,
  viewId: string,
  opens: ExtensionWebViewProps["opens"],
  documents: ExtensionDocuments | undefined
) {
  const host = useHost()
  const tabs = useCanvasTabs()
  const { layout, show, setOpen } = useWorkbench()
  const [link, openLink] = useState<{ readonly path: string }>()
  const followed = useRef(link)

  useEffect(() => {
    const open = (path: string) => {
      const id = documentTab(viewId, path)
      if (layout.left.includes(id)) return show(id)
      tabs.open(id, viewId)
      setOpen("right", true)
    }
    if (!documents) return
    const known = handledBy(host)
    const key = `${sessionId}:${viewId}`
    const before = known.get(key) ?? 0
    for (const { seq, payload } of opens) {
      if (seq <= before) continue
      const path = documents.asked(payload)
      if (path !== undefined) open(path)
    }
    const last = opens.at(-1)
    if (last) known.set(key, last.seq)
    if (link && followed.current !== link) open(link.path)
    followed.current = link
  }, [
    documents,
    host,
    layout,
    link,
    opens,
    sessionId,
    setOpen,
    show,
    tabs,
    viewId,
  ])

  // One the person moved to the Rail's side has no Canvas Tab, but is open.
  const prefix = documentTab(viewId, "")
  const ids = documents ? new Set([...tabs.ids, ...layout.left]) : []
  return {
    paths: [...ids]
      .filter((id) => id.startsWith(prefix))
      .map((id) => id.slice(prefix.length)),
    openDocument: useCallback((path: string) => openLink({ path }), []),
  }
}
