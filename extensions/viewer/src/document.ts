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

/** The path a payload names: a request to open, or a changed document. */
export function pathOf(payload: unknown) {
  return payload &&
    typeof payload === "object" &&
    "path" in payload &&
    typeof payload.path === "string"
    ? payload.path
    : undefined
}

/**
 * Whether a document's Tab may close. A draft that can still save goes on
 * saving by itself; one that can't is the person's to discard.
 */
export function closeDocument(path: string, sessionId: string) {
  const autosave = autosaveFor(sessionId)
  const state = autosave.snapshot().get(path)?.state
  if (state !== "conflict" && state !== "error") return true
  return window.confirm("Discard your unsaved edits?") && autosave.discard(path)
}

/** One open document: read, watched on the Host, and autosaved as edited. */
export function useDocument(
  { client, sessionId }: Pick<ExtensionWebViewProps, "client" | "sessionId">,
  path: string
) {
  const autosave = useMemo(() => autosaveFor(sessionId), [sessionId])
  const drafts = useSyncExternalStore(
    autosave.subscribe,
    autosave.snapshot,
    autosave.snapshot
  )
  const [doc, setDoc] = useState<Document>()
  const [error, setError] = useState<string>()
  const watching = useRef<Promise<unknown>>(undefined)
  const revision = useRef(0)

  const read = useCallback(async () => {
    const mine = ++revision.current
    const current = () => revision.current === mine
    const watch = (watching.current ??= client.request("watch", { path }))
    let subscribed = false
    try {
      await watch
      subscribed = true
      if (!current()) return
      const next = await client.request<Document>("read", { path })
      if (!current()) return
      setDoc(next)
      setError(undefined)
    } catch (reason) {
      if (!subscribed && watching.current === watch)
        watching.current = undefined
      if (!current()) return
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not read this document."
      )
    }
  }, [client, path])

  useEffect(
    () =>
      autosave.onDocument((saved, next) => {
        if (saved !== path) return
        ++revision.current
        setDoc(next)
        void read()
      }),
    [autosave, path, read]
  )

  useEffect(() => {
    void read()
    const stop = client.subscribe((event, payload) => {
      if (event === "document_changed" && pathOf(payload) === path) void read()
    })
    const stopReconnect = client.onReconnect(() => {
      watching.current = undefined
      void read()
    })
    return () => {
      stopReconnect()
      stop()
      ++revision.current
      watching.current = undefined
      void client.request("unwatch", { path }).catch(() => {})
    }
  }, [client, path, read])

  const draft = drafts.get(path)
  return {
    doc: doc && { ...doc, content: draft?.content ?? doc.content },
    draft,
    edit: (content: string) => {
      if (doc) autosave.edit(client, path, doc, content)
    },
    retry: () => autosave.retry(client, path),
    loadDisk: () => {
      if (
        window.confirm(
          "Discard your unsaved edits and load the file from disk?"
        ) &&
        autosave.discard(path)
      )
        void read()
    },
    error,
    readAgain: () => void read(),
    dismissError: () => setError(undefined),
  }
}
