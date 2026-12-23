import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { ExtensionWebViewProps } from "@workbench/extension-api"

import { autosaveFor, type Document } from "./autosave.ts"

export type ViewerDocument = Document & { readonly requestPath: string }

function filePath(payload: unknown) {
  return payload &&
    typeof payload === "object" &&
    "path" in payload &&
    typeof payload.path === "string"
    ? payload.path
    : undefined
}

export function useDocuments({
  client,
  opens,
  sessionId,
}: Pick<ExtensionWebViewProps, "client" | "opens" | "sessionId">) {
  const autosave = useMemo(() => autosaveFor(sessionId), [sessionId])
  const drafts = useSyncExternalStore(
    autosave.subscribe,
    autosave.snapshot,
    autosave.snapshot
  )
  const [docs, setDocs] = useState<readonly ViewerDocument[]>([])
  const [selected, select] = useState<string>()
  const [error, setError] = useState<string>()
  const watching = useRef(
    new Map<string, { ready: Promise<unknown>; revision: number }>()
  )
  const lastSeq = useRef(0)

  const put = useCallback((path: string, doc: Document) => {
    setDocs((prev) => {
      const next = { ...doc, requestPath: path }
      return prev.some((item) => item.requestPath === path)
        ? prev.map((item) => (item.requestPath === path ? next : item))
        : [...prev, next]
    })
  }, [])

  const unwatch = useCallback(
    (path: string) => {
      watching.current.delete(path)
      void client.request("unwatch", { path }).catch(() => {})
    },
    [client]
  )

  const read = useCallback(
    async (path: string, activate: boolean) => {
      let watch = watching.current.get(path)
      if (!watch) {
        watch = { ready: client.request("watch", { path }), revision: 0 }
        watching.current.set(path, watch)
      }
      const request = watch
      let subscribed = false
      const revision = ++request.revision
      const current = () =>
        watching.current.get(path) === request && request.revision === revision
      if (activate) select(path)
      try {
        await request.ready
        subscribed = true
        if (!current()) return
        const doc = await client.request<Document>("read", { path })
        if (!current()) return
        put(path, doc)
        setError(undefined)
      } catch (reason) {
        if (!current()) return
        if (!subscribed) watching.current.delete(path)
        setError(
          reason instanceof Error
            ? reason.message
            : "Could not read this document."
        )
      }
    },
    [client, put]
  )

  useEffect(
    () =>
      autosave.onDocument((path, doc) => {
        const watch = watching.current.get(path)
        if (!watch) return
        ++watch.revision
        put(path, doc)
        void read(path, false)
      }),
    [autosave, put, read]
  )

  useEffect(() => {
    const paths = watching.current
    const stop = client.subscribe((event, payload) => {
      const path = filePath(payload)
      if (event === "document_changed" && path && paths.has(path))
        void read(path, false)
    })
    const stopReconnect = client.onReconnect(() => {
      for (const path of [...paths.keys()]) {
        paths.delete(path)
        void read(path, false)
      }
    })
    return () => {
      stopReconnect()
      stop()
      for (const path of paths.keys()) unwatch(path)
      lastSeq.current = 0
    }
  }, [client, read, unwatch])

  useEffect(() => {
    for (const event of opens) {
      if (event.seq <= lastSeq.current) continue
      lastSeq.current = event.seq
      const path = filePath(event.payload)
      if (path) void read(path, true)
    }
  }, [opens, read])

  function close(target: string) {
    if (drafts.has(target)) {
      if (drafts.get(target)?.state === "saving") return
      if (!window.confirm("Discard your unsaved edits?")) return
      autosave.discard(target)
    }
    unwatch(target)
    const next = docs.filter((doc) => doc.requestPath !== target)
    setDocs(next)
    if (selected === target) select(next.at(-1)?.requestPath)
  }

  const active = docs.find((doc) => doc.requestPath === selected) ?? docs[0]
  const draft = active && drafts.get(active.requestPath)
  return {
    docs,
    active: active && { ...active, content: draft?.content ?? active.content },
    draft,
    edit: (content: string) => {
      if (active) autosave.edit(client, active.requestPath, active, content)
    },
    retry: () => {
      if (active) autosave.retry(client, active.requestPath)
    },
    loadDisk: () => {
      if (
        !active ||
        !window.confirm(
          "Discard your unsaved edits and load the file from disk?"
        )
      )
        return
      if (autosave.discard(active.requestPath))
        void read(active.requestPath, false)
    },
    error,
    dismissError: () => setError(undefined),
    open: (path: string) => void read(path, true),
    select: (path: string) => {
      setError(undefined)
      select(path)
    },
    close,
  }
}
