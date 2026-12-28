import type {
  Command,
  Event,
  LoggedEvent,
  SessionSummary,
} from "@workbench/host-api"

const SKIPPED = new Set<Event["type"]>([
  "opened",
  "titled",
  "renamed",
  "pinned",
  "archived",
  "read",
  "prompt_waiting",
  "prompt_removed",
])

export type ReworkHost = {
  summary(sessionId: string): SessionSummary
  log(sessionId: string): readonly LoggedEvent[]
  record(sessionId: string, event: Event): void
  openFork(project: string, forkedFrom: string): string
}

const slug = (name: string | null) => {
  const cleaned = (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `${cleaned || "session"}.html`
}

function sliceEvents(
  log: readonly LoggedEvent[],
  promptIndex?: number
): Event[] {
  const kept: Event[] = []
  let prompts = 0
  for (const { event } of log) {
    if (SKIPPED.has(event.type)) continue
    if (event.type === "prompted") {
      if (promptIndex !== undefined && prompts >= promptIndex) break
      prompts++
    }
    kept.push(event)
  }
  return kept
}

/** Handle fork_session, clone_session, and export_session for the web FakeHost. */
export function runRework(command: Command, host: ReworkHost) {
  switch (command.type) {
    case "fork_session": {
      const source = host.summary(command.sessionId)
      if (source.status !== "idle")
        throw new Error("Wait for the Run to finish")
      const events = sliceEvents(
        host.log(command.sessionId),
        command.promptIndex
      )
      const sessionId = host.openFork(source.project, source.id)
      for (const event of events) host.record(sessionId, event)
      return { sessionId }
    }
    case "clone_session": {
      const source = host.summary(command.sessionId)
      if (source.status !== "idle")
        throw new Error("Wait for the Run to finish")
      const events = sliceEvents(host.log(command.sessionId))
      const sessionId = host.openFork(source.project, source.id)
      for (const event of events) host.record(sessionId, event)
      return { sessionId }
    }
    case "export_session": {
      const summary = host.summary(command.sessionId)
      const title = summary.name?.trim() || "Session"
      return {
        filename: slug(summary.name),
        html: `<!doctype html><html><head><title>${title}</title></head><body></body></html>`,
      }
    }
  }
}
