import type {
  CatchUp,
  Command,
  Conversation,
  Event,
  SandboxSite,
  SessionSummary,
} from "@workbench/host-api"

import { listedSubagent } from "./fake-subagents"

/*
 * How the FakeHost keeps its Sessions as the Rail lists them, as the real
 * Host's sessions context does: names, pins, archives, deletions, what
 * is unread, the Model, and a Subagent's link and Report (fake-subagents.ts).
 */

/** What the listing needs of the FakeHost. */
export type ListingHost = {
  summaries(): SessionSummary[]
  summary(sessionId: string): SessionSummary
  record(sessionId: string, event: Event): void
  stop(sessionId: string): void
  remove(sessionId: string): void
}

/** The listing commands, or undefined for any other. */
export function runListing(command: Command, host: ListingHost) {
  switch (command.type) {
    case "rename_session":
      host.record(command.sessionId, { type: "renamed", name: command.name })
      return {}
    case "pin_session":
      host.record(command.sessionId, {
        type: "pinned",
        pinned: command.pinned,
      })
      return {}
    case "archive_session":
      archive(host, command.sessionId, command.archived)
      return {}
    case "delete_session":
      host.remove(command.sessionId)
      return {}
    case "archive_project":
    case "delete_project":
      for (const { id, project, worktree } of host.summaries())
        if (
          project === command.project ||
          worktree?.repository === command.project
        )
          if (command.type === "archive_project") archive(host, id, true)
          else host.remove(id)
      return {}
    case "read_session":
      if (host.summary(command.sessionId).unread)
        host.record(command.sessionId, { type: "read" })
      return {}
  }
  return undefined
}

/** Archive a Session, stopping its Run and unpinning it; or restore it. */
export function archive(
  host: ListingHost,
  sessionId: string,
  archived: boolean
) {
  if (archived) {
    host.stop(sessionId)
    if (host.summary(sessionId).pinned)
      host.record(sessionId, { type: "pinned", pinned: false })
  }
  host.record(sessionId, { type: "archived", archived })
}

/** A Session just opened, before its `opened` Event is listed. */
export function unlisted(
  id: string,
  project: string,
  sandboxed?: boolean,
  providerSites: readonly SandboxSite[] = []
): SessionSummary {
  const at = { pinned: false, archived: false, activeAt: 0, unread: false }
  return {
    id,
    project,
    name: null,
    status: "idle",
    question: null,
    ...at,
    ...listedSandbox(sandboxed, project, providerSites),
  }
}

/** How a Client attaching to `kept` catches up: from its state now. */
export function fresh(
  epoch: string,
  kept: { log: readonly unknown[]; conversation: Conversation }
): CatchUp {
  return {
    kind: "fresh",
    position: { epoch, sequence: kept.log.length },
    conversation: kept.conversation,
  }
}

/** A Session's name, once `event` changes it. */
function listedName(summary: SessionSummary, event: Event) {
  if (event.type === "prompted") summary.name ??= event.text
  if (event.type === "titled") summary.name = event.title
  if (event.type === "renamed") summary.name = event.name
}

/** A Session's Status and Question, as its Conversation has them. */
function listedStatus(summary: SessionSummary, conversation: Conversation) {
  summary.status = conversation.status
  summary.question = conversation.question?.title ?? null
}

/**
 * What `event` changes in how a Session is listed, its Status and Question
 * from its `conversation` as `event` left it; `now` is the Host's clock.
 */
/** How many times the Session's Agent compacted, once it has. */
function listedCompactions(
  summary: SessionSummary,
  { compactions }: Conversation
) {
  if (compactions) summary.compactions = compactions
}

export function listed(
  summary: SessionSummary,
  event: Event,
  now: number,
  conversation: Conversation
) {
  listedSubagent(summary, event, conversation)
  listedStatus(summary, conversation)
  listedName(summary, event)
  listedCompactions(summary, conversation)
  switch (event.type) {
    case "opened":
      summary.activeAt = now
      if (event.forkedFrom) summary.forkedFrom = event.forkedFrom
      if (event.agent) summary.agent = event.agent
      return
    case "prompted":
      summary.activeAt = now
      return
    case "model_chosen":
      summary.model = event.model
      return
    case "usage":
      summary.usage = event.usage
      return
    case "pinned":
      summary.pinned = event.pinned
      return
    case "archived":
      summary.archived = event.archived
      return
    case "run_settled":
      summary.unread ||= !event.stopped && !event.interrupted
      return
    case "read":
      summary.unread = false
  }
}

/**
 * Whether a Session's Agent is sandboxed, as a Host that decided so lists
 * it: to its folder alone. Unsaid, as a Host that doesn't say.
 */
function listedSandbox(
  sandboxed: boolean | undefined,
  project: string,
  providerSites: readonly SandboxSite[]
): Pick<SessionSummary, "sandbox"> {
  if (sandboxed === undefined) return {}
  return {
    sandbox: sandboxed
      ? {
          state: "sandboxed",
          changes: [
            { path: project, why: "folder" },
            { path: "/Users/me/.npm", why: "caches" },
          ],
          protects: [],
          reads: [],
          reaches: [
            ...providerSites,
            { host: "registry.npmjs.org", for: "npm" },
            { host: "github.com", for: "GitHub" },
            { host: "api.github.com", for: "GitHub" },
          ],
        }
      : { state: "unsandboxed", reason: "nono can't run on this Host." },
  }
}
