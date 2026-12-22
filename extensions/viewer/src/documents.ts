import { useCallback, useEffect, useRef, useState } from "react"
import type { ExtensionWebViewProps } from "@workbench/extension-api"

type Document = {
  readonly path: string
  readonly title: string
  readonly kind: "markdown" | "html"
  readonly source: "project" | "artifact"
  readonly content: string
}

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
}: Pick<ExtensionWebViewProps, "client" | "opens">) {
  const [docs, setDocs] = useState<readonly ViewerDocument[]>([])
  const [selected, select] = useState<string>()
  const [error, setError] = useState<string>()
  const watching = useRef(
    new Map<string, { ready: Promise<unknown>; revision: number }>()
  )
  const lastSeq = useRef(0)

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
        setDocs((prev) => {
          const next = { ...doc, requestPath: path }
          return prev.some((item) => item.requestPath === path)
            ? prev.map((item) => (item.requestPath === path ? next : item))
            : [...prev, next]
        })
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
    [client]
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
    unwatch(target)
    const next = docs.filter((doc) => doc.requestPath !== target)
    setDocs(next)
    if (selected === target) select(next.at(-1)?.requestPath)
  }

  return {
    docs,
    active: docs.find((doc) => doc.requestPath === selected) ?? docs[0],
    error,
    open: (path: string) => void read(path, true),
    select,
    close,
  }
}
