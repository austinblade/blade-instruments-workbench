import { createHash, randomUUID } from "node:crypto"
import {
  constants,
  lstatSync,
  realpathSync,
  renameSync,
  unlinkSync,
  type BigIntStats,
} from "node:fs"
import { open } from "node:fs/promises"
import path from "node:path"

import type { ExtensionRequestContext } from "@workbench/extension-api"

import { resolveViewerPath } from "./path-guard.ts"

const DOCUMENT_LIMIT = 1024 * 1024
const CHANGED = "The file changed while the Viewer was accessing it."
const TOO_LARGE = "This document is larger than 1 MiB."

type Scope = Pick<ExtensionRequestContext, "projectPath" | "artifactsDir">

const SYSTEM_ERRORS: Record<string, string> = {
  ENOENT: "there's no file at that path",
  ENOTDIR: "there's no file at that path",
  EISDIR: "it is a folder, not a file",
  EACCES: "the Host isn't allowed to read it",
  EPERM: "the Host isn't allowed to read it",
  ELOOP: "it is a symbolic link the Viewer won't follow",
}

/**
 * The file system's errors name an absolute Host path and an errno. Say
 * which document, in the words it was asked for, and what is wrong with it.
 * The Viewer's own refusals are already plain and pass through.
 */
export function plainError(requested: string, error: unknown): Error {
  const code =
    error instanceof Error && "code" in error ? String(error.code) : undefined
  const reason = code ? SYSTEM_ERRORS[code] : undefined
  if (reason) return new Error(`Couldn't open ${requested}: ${reason}.`)
  if (error instanceof Error && !code) return error
  return new Error(`Couldn't open ${requested}.`)
}

export function resolve(scope: Scope, requested: string) {
  return resolveViewerPath(requested, scope.projectPath, scope.artifactsDir)
}

function identity(stat: BigIntStats) {
  return `${stat.dev}:${stat.ino}`
}

function version(stat: BigIntStats) {
  return `${identity(stat)}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}:${stat.nlink}`
}

function revision(file: string, stat: BigIntStats, content: Buffer) {
  return createHash("sha256")
    .update(JSON.stringify([file, version(stat)]))
    .update(content)
    .digest("hex")
}

function checkPath(
  scope: Scope,
  requested: string,
  resolved: string,
  stat: BigIntStats
) {
  if (resolve(scope, requested).resolvedPath !== resolved)
    throw new Error(CHANGED)
  const current = lstatSync(resolved, { bigint: true })
  if (!current.isFile() || version(current) !== version(stat))
    throw new Error(CHANGED)
}

async function snapshot(scope: Scope, requested: string) {
  const { resolvedPath, displayPath, ...metadata } = resolve(scope, requested)
  const file = await open(
    resolvedPath,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  )
  try {
    const stat = await file.stat({ bigint: true })
    if (!stat.isFile())
      throw new Error("The Viewer can only open regular files.")
    if (stat.size > DOCUMENT_LIMIT) throw new Error(TOO_LARGE)
    checkPath(scope, requested, resolvedPath, stat)
    const buffer = Buffer.alloc(Number(stat.size) + 1)
    let count = 0
    while (count < buffer.length) {
      const { bytesRead } = await file.read(
        buffer,
        count,
        buffer.length - count,
        count
      )
      if (!bytesRead) break
      count += bytesRead
    }
    if (count > DOCUMENT_LIMIT) throw new Error(TOO_LARGE)
    checkPath(scope, requested, resolvedPath, stat)
    if (BigInt(count) !== stat.size) throw new Error(CHANGED)
    const content = buffer.subarray(0, count)
    return {
      resolvedPath,
      stat,
      document: {
        ...metadata,
        path: displayPath,
        content: content.toString("utf8"),
        revision: revision(resolvedPath, stat, content),
      },
    }
  } finally {
    await file.close()
  }
}

export async function readDocument(scope: Scope, requested: string) {
  return (await snapshot(scope, requested)).document
}

function writable(
  file: Awaited<ReturnType<typeof snapshot>>,
  resolved: string
) {
  if (file.resolvedPath !== resolved) throw new Error(CHANGED)
  if (file.stat.nlink !== 1n)
    throw new Error("The Viewer cannot save a file with multiple hard links.")
}

function directoryVersion(directory: string) {
  const stat = lstatSync(directory, { bigint: true })
  if (!stat.isDirectory() || realpathSync(directory) !== directory)
    throw new Error(CHANGED)
  return identity(stat)
}

function removeStage(
  directory: string,
  parent: string,
  file: string,
  inode: string
) {
  try {
    if (directoryVersion(directory) !== parent) return
    const entry = lstatSync(file, { bigint: true, throwIfNoEntry: false })
    if (entry && identity(entry) === inode) unlinkSync(file)
  } catch {
    // The directory may no longer be reachable. Don't follow it or mask the
    // save result trying to clean up a temporary file.
  }
}

async function saveDocument(
  scope: Scope,
  requested: string,
  resolved: string,
  content: Buffer,
  base: string
) {
  const current = await snapshot(scope, requested)
  writable(current, resolved)
  if (current.document.revision !== base)
    return { status: "conflict", document: current.document } as const

  // Replace the directory entry rather than modifying the old inode. A
  // hard link created by another process cannot redirect our writes.
  const directory = path.dirname(resolved)
  const parent = directoryVersion(directory)
  const temporary = path.join(directory, `.viewer-${randomUUID()}.tmp`)
  checkPath(scope, requested, resolved, current.stat)
  const staged = await open(temporary, "wx", 0o600)
  let inode: string | undefined
  let renamed = false
  try {
    inode = identity(await staged.stat({ bigint: true }))
    if (
      directoryVersion(directory) !== parent ||
      identity(lstatSync(temporary, { bigint: true })) !== inode
    )
      throw new Error(CHANGED)
    await staged.writeFile(content)
    await staged.chmod(Number(current.stat.mode & 0o777n))
    const stagedStat = await staged.stat({ bigint: true })
    const latest = await snapshot(scope, requested)
    writable(latest, resolved)
    if (latest.document.revision !== base)
      return { status: "conflict", document: latest.document } as const

    // No await between these checks and rename. This narrows the race with
    // external editors; a portable filesystem rename is not a compare-and-swap.
    if (directoryVersion(directory) !== parent) throw new Error(CHANGED)
    const candidate = lstatSync(temporary, { bigint: true })
    if (!candidate.isFile() || version(candidate) !== version(stagedStat))
      throw new Error(CHANGED)
    checkPath(scope, requested, resolved, latest.stat)
    renameSync(temporary, resolved)
    renamed = true
    return {
      status: "saved",
      document: {
        ...latest.document,
        content: content.toString("utf8"),
        revision: revision(
          resolved,
          await staged.stat({ bigint: true }),
          content
        ),
      },
    } as const
  } finally {
    if (!renamed && inode) removeStage(directory, parent, temporary, inode)
    await staged.close()
  }
}

export function viewerSaves() {
  const pending = new Map<string, Promise<unknown>>()
  return async (scope: Scope, path: string, payload: unknown) => {
    if (
      !payload ||
      typeof payload !== "object" ||
      !("content" in payload) ||
      typeof payload.content !== "string" ||
      !("revision" in payload) ||
      typeof payload.revision !== "string" ||
      !payload.revision
    )
      throw new Error("Viewer save requires source content and a revision.")
    if (Buffer.byteLength(payload.content, "utf8") > DOCUMENT_LIMIT)
      throw new Error(TOO_LARGE)
    const resolved = resolve(scope, path).resolvedPath
    const content = Buffer.from(payload.content, "utf8")
    const base = payload.revision
    const queued = pending.get(resolved)
    const save = async () => {
      await queued?.catch(() => {})
      return saveDocument(scope, path, resolved, content, base)
    }
    const result = save()
    pending.set(resolved, result)
    try {
      return await result
    } finally {
      if (pending.get(resolved) === result) pending.delete(resolved)
    }
  }
}
