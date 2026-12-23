import type {
  Conversation,
  Event,
  ModelChoice,
  Partial,
  SessionSummary,
} from "@workbench/host-api"

/*
 * Delegations on the fake Host (fake-host.ts), as its Agent would make
 * them: one Session per Subagent, linked to the Session that delegated,
 * each prompted with its Brief; and how a Subagent is listed, as the real
 * Host's sessions context lists it: its Brief, and its Report once its
 * first Run settles.
 */

/** What a Delegation needs of the fake Host. */
type Host = {
  openSession(
    path: string,
    model?: ModelChoice,
    forkedFrom?: string,
    agent?: string,
    delegatedBy?: { sessionId: string; delegationId: string; order?: number }
  ): string
  happen(sessionId: string, ...events: Event[]): void
  willReply(parts: string[], pause?: "none" | "before" | "between"): void
  summary(sessionId: string): SessionSummary | undefined
  agent: { prompt(sessionId: string, text: string): void }
}

/**
 * A Subagent as a Scenario delegates to it: its Named Agent, and what it
 * writes. It settles having written `reply`, or works until let go on,
 * having written `sofar`, if anything.
 */
export type Delegate = {
  agent: string
  reply?: string
  sofar?: string
  /** The branch of its Worktree, if its tools change files. */
  branch?: string
}

/** The Model each Named Agent runs on, as a Scenario's Host has it. */
export const SUBAGENT_MODEL: ModelChoice = {
  providerId: "anthropic",
  modelId: "claude-haiku-5-5",
  thinking: "low",
}

/** The Brief the Agent gives `agent`. */
export const briefFor = (agent: string) => `${agent}: map the importer`

let delegations = 0

/** The Session `sessionId`'s Agent delegates to `delegates`; their Sessions. */
export function delegate(host: Host, sessionId: string, delegates: Delegate[]) {
  const delegationId = `delegation-${++delegations}`
  const project = host.summary(sessionId)!.project
  const subagents = delegates.map(({ agent }, order) => ({
    sessionId: host.openSession(project, undefined, undefined, agent, {
      sessionId,
      delegationId,
      order,
    }),
    agent,
    brief: briefFor(agent),
  }))
  host.happen(sessionId, { type: "delegated", delegationId, subagents })
  for (const [i, { reply, sofar, branch }] of delegates.entries()) {
    const { sessionId: id, brief } = subagents[i]!
    if (branch) host.summary(id)!.worktree = { repository: project, branch }
    host.happen(id, { type: "model_chosen", model: SUBAGENT_MODEL })
    if (reply !== undefined) host.willReply([reply])
    else if (sofar !== undefined) host.willReply([sofar, "Done."], "between")
    else host.willReply(["Done."], "before")
    host.agent.prompt(id, brief)
  }
  return subagents.map((s) => s.sessionId)
}

/**
 * The Session `sessionId`'s Subagents report back, as the Host hands their
 * Reports to its Agent once the last settles: each one's `text`, by its
 * Agent. The Prompt reads as the Host's does, a section each.
 */
export function reportBack(
  host: Host,
  sessionId: string,
  subagentIds: readonly string[],
  texts: Record<string, string>
) {
  const reports = subagentIds.map((id) => {
    const { agent, subagent } = host.summary(id)!
    const partial = subagent!.report?.partial
    return {
      sessionId: id,
      agent: agent!,
      brief: subagent!.brief,
      text: texts[agent!] ?? "",
      ...(partial && { partial }),
    }
  })
  const delegationId = host.summary(subagentIds[0]!)!.subagent!.delegationId
  const text = [
    "Your Subagents have reported. A partial Report is as far as one got.",
    ...reports.map(
      (r) => `## ${r.agent} · Session ${r.sessionId}\n\n${r.text}`
    ),
  ].join("\n\n")
  host.happen(
    sessionId,
    { type: "reported", delegationId, reports },
    { type: "prompted", text, reports: delegationId }
  )
  return text
}

/** Why a Run that settled so leaves a partial Report, if it does. */
const partialOf = (
  event: Extract<Event, { type: "run_settled" }>
): Partial | undefined =>
  event.stopped
    ? "stopped"
    : event.outOfTime
      ? "out_of_time"
      : event.interrupted
        ? "interrupted"
        : undefined

/** A Report: the Subagent's last Message, so far. */
const lastMessage = (conversation: Conversation) =>
  conversation.items
    .flatMap((item) => (item.kind === "message" ? [item.text] : []))
    .at(-1) ?? ""

/** What `event` changes in how a Subagent is listed. */
export function listedSubagent(
  summary: SessionSummary,
  event: Event,
  conversation: Conversation
) {
  // A Subagent's times are the clock's, not the Host's ticks: they say
  // how long it ran.
  const now = Date.now()
  if (event.type === "opened" && event.delegatedBy)
    summary.subagent = {
      delegatedBy: event.delegatedBy.sessionId,
      delegationId: event.delegatedBy.delegationId,
      order: event.delegatedBy.order,
      brief: "",
      at: now,
    }
  // Replaced, never changed: a Client may hold the one it was sent.
  const subagent = summary.subagent
  if (!subagent) return
  if (event.type === "prompted" && !subagent.brief)
    summary.subagent = { ...subagent, brief: event.text }
  if (event.type === "merged")
    summary.subagent = { ...subagent, merged: event.changes }
  if (event.type === "run_settled" && !subagent.report) {
    const partial = partialOf(event)
    const excerpt = lastMessage(conversation).slice(0, 200)
    summary.subagent = {
      ...subagent,
      report: { excerpt, ...(partial && { partial }), at: now },
    }
  }
}
