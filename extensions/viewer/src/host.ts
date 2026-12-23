import { watch } from "node:fs"
import path from "node:path"

import type {
  ExtensionHostContext,
  ExtensionHostPart,
  ExtensionRequestContext,
} from "@workbench/extension-api"

import { plainError, readDocument, resolve, viewerSaves } from "./host-file.ts"
import { OPEN_VIEWER_TOOL, VIEWER_VIEW_ID, viewerManifest } from "./manifest.ts"

const WATCH_LIMIT = 32

type Watch = {
  clientId: string
  sessionId: string
  stop(): void
}

function pathArg(payload: unknown): string {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "path" in payload &&
    typeof payload.path === "string"
  )
    return payload.path
  throw new Error("Viewer request requires a path.")
}

function watchDocument(file: string, changed: () => void, failed: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const name = path.basename(file)
  const watcher = watch(path.dirname(file), (_event, filename) => {
    if (filename && filename !== name) return
    clearTimeout(timer)
    timer = setTimeout(changed, 60)
  })
  watcher.on("error", failed)
  return () => {
    clearTimeout(timer)
    watcher.close()
  }
}

export function createViewerHost(): ExtensionHostPart {
  const save = viewerSaves()
  const watches = new Map<string, Watch>()
  const stop = (key: string) => {
    watches.get(key)?.stop()
    watches.delete(key)
  }
  const stopWhere = (predicate: (watch: Watch) => boolean) => {
    for (const [key, watch] of watches) if (predicate(watch)) stop(key)
  }

  const respond = async (
    action: string,
    requested: string,
    payload: unknown,
    ctx: ExtensionRequestContext,
    host: ExtensionHostContext
  ) => {
    const { clientId, sessionId } = ctx
    const key = JSON.stringify([clientId, sessionId, requested])
    switch (action) {
      case "read":
        return readDocument(ctx, requested)
      case "save":
        return save(ctx, requested, payload)
      case "unwatch":
        stop(key)
        return {}
      case "watch": {
        const file = resolve(ctx, requested)
        if (watches.has(key)) return { path: file.displayPath }
        if (
          [...watches.values()].filter((watch) => watch.clientId === clientId)
            .length >= WATCH_LIMIT
        )
          throw new Error("Too many open Viewer documents.")
        const changed = () =>
          host.emit(sessionId, "document_changed", { path: requested })
        watches.set(key, {
          clientId,
          sessionId,
          stop: watchDocument(file.resolvedPath, changed, () => {
            stop(key)
            changed()
          }),
        })
        return { path: file.displayPath }
      }
      default:
        throw new Error("Unknown Viewer action.")
    }
  }

  return {
    manifest: viewerManifest,
    async callTool(call, host) {
      if (call.toolName !== OPEN_VIEWER_TOOL)
        return { text: "Unknown Viewer tool.", isError: true }
      try {
        const {
          content: _content,
          revision: _revision,
          ...document
        } = await readDocument(call, pathArg(call.input))
        host.openView(call.sessionId, VIEWER_VIEW_ID, document)
        return {
          text: `Opened ${document.path} in the Viewer.`,
          details: document,
        }
      } catch (error) {
        const { path } = (call.input ?? {}) as { path?: unknown }
        const named = typeof path === "string" ? path : "the document"
        return { text: plainError(named, error).message, isError: true }
      }
    },
    async handleRequest(action, payload, ctx, host) {
      const requested = pathArg(payload)
      try {
        return await respond(action, requested, payload, ctx, host)
      } catch (error) {
        throw plainError(requested, error)
      }
    },
    closeSession: (id) => stopWhere((watch) => watch.sessionId === id),
    closeClient: (id) => stopWhere((watch) => watch.clientId === id),
    close: () => stopWhere(() => true),
  }
}
