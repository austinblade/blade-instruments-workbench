import type { Attachment } from "@workbench/host-api"

import { draftFrom, type Draft } from "./composer/attaching"

export type ComposerSeed = {
  text: string
  drafts: Draft[]
}

/** One-shot handoff from "Edit and send again" into the forked Session's Composer. */
const seeds = new Map<string, ComposerSeed>()

export function seedComposer(sessionId: string, seed: ComposerSeed) {
  seeds.set(sessionId, seed)
}

export function takeComposerSeed(sessionId: string): ComposerSeed | undefined {
  const seed = seeds.get(sessionId)
  if (seed) seeds.delete(sessionId)
  return seed
}

/** Read a Prompt's kept Attachments back into Composer Drafts. */
export async function loadDrafts(
  host: {
    readAttachment(sessionId: string, attachmentId: string): Promise<string>
  },
  sessionId: string,
  attachments: readonly Attachment[] | undefined
): Promise<Draft[]> {
  if (!attachments?.length) return []
  return Promise.all(
    attachments.map(async (a) =>
      draftFrom(a, await host.readAttachment(sessionId, a.id))
    )
  )
}

type DownloadHandler = (filename: string, html: string) => void
let customDownload: DownloadHandler | undefined

/** Swap the browser download trigger in tests so no OS save sheet opens. */
export function setDownloadHandler(handler: DownloadHandler | undefined) {
  customDownload = handler
}

/** Save an exported HTML document as `filename` in the browser. */
export function downloadHtml(filename: string, html: string) {
  if (customDownload) return customDownload(filename, html)
  const url = URL.createObjectURL(
    new Blob([html], { type: "text/html;charset=utf-8" })
  )
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}
