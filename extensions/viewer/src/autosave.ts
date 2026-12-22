import type { ExtensionWebClient } from "@workbench/extension-api"

export type Document = {
  readonly path: string
  readonly title: string
  readonly kind: "markdown" | "html"
  readonly source: "project" | "artifact"
  readonly content: string
  readonly revision: string
}

type SaveResult = {
  status: "saved" | "conflict"
  document: Document
}

type State = "pending" | "saving" | "conflict" | "error"
type Draft = { content: string; revision: string; state: State; error?: string }
const QUIET_MS = 450
const empty: ReadonlyMap<string, Draft> = new Map()
const sessions = new Map<string, Autosave>()

// A Canvas tab can unmount while a save is pending. Keep only unfinished
// drafts outside React, and continue saving them when their view is hidden.
export function autosaveFor(sessionId: string) {
  return sessions.get(sessionId) ?? new Autosave(sessionId)
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault()
}

class Autosave {
  private readonly sessionId: string
  private drafts = empty
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly listeners = new Set<() => void>()
  private readonly updates = new Set<(path: string, doc: Document) => void>()

  constructor(sessionId: string) {
    this.sessionId = sessionId
  }

  snapshot = () => this.drafts
  subscribe = (publish: () => void) => {
    this.listeners.add(publish)
    return () => this.listeners.delete(publish)
  }

  onDocument(update: (path: string, doc: Document) => void) {
    this.updates.add(update)
    return () => {
      this.updates.delete(update)
    }
  }

  edit(
    client: ExtensionWebClient,
    path: string,
    doc: Document,
    content: string
  ) {
    const previous = this.drafts.get(path)
    if (previous?.content === content || (!previous && doc.content === content))
      return
    const state = previous?.state ?? "pending"
    this.set(path, {
      content,
      revision: previous?.revision ?? doc.revision,
      state: state === "error" ? "pending" : state,
    })
    if (state === "pending" || state === "error") this.schedule(client, path)
  }

  discard(path: string) {
    if (this.drafts.get(path)?.state === "saving") return false
    clearTimeout(this.timers.get(path))
    this.timers.delete(path)
    this.set(path, undefined)
    return true
  }

  retry(client: ExtensionWebClient, path: string) {
    const draft = this.drafts.get(path)
    if (draft?.state !== "error") return
    this.set(path, { ...draft, state: "pending", error: undefined })
    this.schedule(client, path)
  }

  private set(path: string, draft: Draft | undefined) {
    const next = new Map(this.drafts)
    if (draft) next.set(path, draft)
    else next.delete(path)
    this.drafts = next.size ? next : empty
    if (next.size) sessions.set(this.sessionId, this)
    else if (sessions.get(this.sessionId) === this)
      sessions.delete(this.sessionId)
    if (sessions.size) window.addEventListener("beforeunload", warnBeforeUnload)
    else window.removeEventListener("beforeunload", warnBeforeUnload)
    for (const publish of this.listeners) publish()
  }

  private schedule(client: ExtensionWebClient, path: string) {
    clearTimeout(this.timers.get(path))
    this.timers.set(
      path,
      setTimeout(() => {
        this.timers.delete(path)
        void this.save(client, path)
      }, QUIET_MS)
    )
  }

  private async save(client: ExtensionWebClient, path: string) {
    const draft = this.drafts.get(path)
    if (draft?.state !== "pending") return
    this.set(path, { ...draft, state: "saving" })
    try {
      const { status, document } = await client.request<SaveResult>("save", {
        path,
        revision: draft.revision,
        content: draft.content,
      })
      const latest = this.drafts.get(path) ?? draft
      for (const update of this.updates) update(path, document)
      if (latest.content === document.content) this.set(path, undefined)
      else if (status === "conflict")
        this.set(path, { ...latest, state: "conflict" })
      else {
        this.set(path, {
          ...latest,
          revision: document.revision,
          state: "pending",
        })
        this.schedule(client, path)
      }
    } catch (reason) {
      const latest = this.drafts.get(path) ?? draft
      const error =
        reason instanceof Error
          ? reason.message
          : "Could not save this document."
      this.set(path, { ...latest, state: "error", error })
    }
  }
}
