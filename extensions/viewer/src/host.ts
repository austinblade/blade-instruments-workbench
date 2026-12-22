import { constants, watch } from "node:fs"
import { lstat, open } from "node:fs/promises"
import path from "node:path"

import type {
  ExtensionHostPart,
  ExtensionRequestContext,
} from "@workbench/extension-api"

import { OPEN_VIEWER_TOOL, VIEWER_VIEW_ID, viewerManifest } from "./manifest.ts"
import { resolveViewerPath } from "./path-guard.ts"

const DOCUMENT_LIMIT = 1024 * 1024
const WATCH_LIMIT = 32

type Scope = Pick<ExtensionRequestContext, "projectPath" | "artifactsDir">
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

function resolve(scope: Scope, requested: string) {
  return resolveViewerPath(requested, scope.projectPath, scope.artifactsDir)
}

async function readDocument(scope: Scope, requested: string) {
  const { resolvedPath, displayPath, ...document } = resolve(scope, requested)
  const file = await open(
    resolvedPath,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  )
  try {
    const before = await file.stat()
    if (!before.isFile())
      throw new Error("The Viewer can only open regular files.")
    if (before.size > DOCUMENT_LIMIT)
      throw new Error("This document is larger than 1 MiB.")
    const checked = resolve(scope, requested)
    const after = await lstat(checked.resolvedPath)
    if (
      checked.resolvedPath !== resolvedPath ||
      after.dev !== before.dev ||
      after.ino !== before.ino
    )
      throw new Error("The file changed while the Viewer was opening it.")
    const buffer = Buffer.alloc(before.size + 1)
    let count = 0
    while (count < buffer.length) {
      const { bytesRead } = await file.read(
        buffer,
        count,
        buffer.length - count,
        count
      )
      if (bytesRead === 0) break
      count += bytesRead
    }
    if (count > DOCUMENT_LIMIT)
      throw new Error("This document is larger than 1 MiB.")
    return {
      ...document,
      path: displayPath,
      content: buffer.toString("utf8", 0, count),
    }
  } finally {
    await file.close()
  }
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
  const watches = new Map<string, Watch>()
  const stop = (key: string) => {
    watches.get(key)?.stop()
    watches.delete(key)
  }
  const stopWhere = (predicate: (watch: Watch) => boolean) => {
    for (const [key, watch] of watches) if (predicate(watch)) stop(key)
  }

  return {
    manifest: viewerManifest,
    async callTool(call, host) {
      if (call.toolName !== OPEN_VIEWER_TOOL)
        return { text: "Unknown Viewer tool.", isError: true }
      try {
        const { content: _content, ...document } = await readDocument(
          call,
          pathArg(call.input)
        )
        host.openView(call.sessionId, VIEWER_VIEW_ID, document)
        return {
          text: `Opened ${document.path} in the Viewer.`,
          details: document,
        }
      } catch (error) {
        return {
          text:
            error instanceof Error
              ? error.message
              : "Could not open the document.",
          isError: true,
        }
      }
    },
    async handleRequest(action, payload, ctx, host) {
      const requested = pathArg(payload)
      const { clientId, sessionId } = ctx
      const key = JSON.stringify([clientId, sessionId, requested])
      switch (action) {
        case "read":
          return readDocument(ctx, requested)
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
    },
    closeSession: (id) => stopWhere((watch) => watch.sessionId === id),
    closeClient: (id) => stopWhere((watch) => watch.clientId === id),
    close: () => stopWhere(() => true),
  }
}
