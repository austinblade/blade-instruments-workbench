import type {
  RuntimeSessionTools,
  RuntimeToolResult,
} from "@workbench/agent-runtime"
import type {
  DelegatedSubagent,
  Event,
  SessionSummary,
} from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import {
  DELEGATE,
  MERGE,
  agentList,
  briefsIn,
  delegationTool,
  mergeTool,
  reportsPrompt,
  startedText,
  type ReportText,
} from "./delegation-tools.ts"
import type { NamedAgents } from "./named-agents.ts"
import type {
  Clock,
  SessionAgent,
  SubagentWorktrees,
  ToolCatalog,
} from "./ports/index.ts"

type Delegated = Extract<Event, { type: "delegated" }>
type DelegatedBy = {
  sessionId: string
  delegationId: string
  order?: number
}

/** What Delegation needs from the rest of the sessions context. */
export type DelegatingNeeds = {
  clock: Clock
  named: NamedAgents
  /** The Session `id`, if it is on this Host. */
  get(id: string): Session | undefined
  record(session: Session, event: Event): void
  /** Open a Subagent's Session in `folder`, as `agent`. */
  open(
    folder: string,
    agent: SessionAgent,
    delegatedBy: DelegatedBy
  ): Promise<Session>
  /** Prompt a Session, starting a Run or waiting behind the one going. */
  prompt(id: string, text: string): Promise<void>
  /** `text`, the Reports of Delegation `reports`, waits queued. */
  queue(session: Session, text: string, reports: string): void
  /** Hand back the Reports of Delegation `reports`: a Run, or queued. */
  report(id: string, text: string, reports: string): Promise<void>
  stop(id: string, why: { outOfTime: boolean }): Promise<unknown>
  /** Where a Subagent that changes files works; its Session's if absent. */
  worktrees?: SubagentWorktrees
  /** Where a Subagent as `agent` compacts; null if it doesn't (adr/0016). */
  compactsAt(agent: SessionAgent): Promise<number | null>
}

const refused = (text: string): RuntimeToolResult => ({ text, isError: true })

/** Whether `agent`'s tools change files: any Tool Kind but reading. */
const changesFiles = (agent: SessionAgent) =>
  !agent.tools || agent.tools.some((kind) => !["read", "search"].includes(kind))

const delegations = (session: Session) =>
  session.history.filter((e): e is Delegated => e.type === "delegated")

const reported = (session: Session, delegationId: string) =>
  session.history.some(
    (e) => e.type === "reported" && e.delegationId === delegationId
  )

/**
 * Delegation (adr/0013): a Session's Agent starts Subagents, each a Session
 * of its own with its Brief as its first Prompt, and goes on. Once the
 * last of them settles, their Reports reach it together as one Prompt,
 * queued if it is working. All of it is worked out again from the
 * Sessions' Events, so a Delegation outlives a restart of the Host.
 */
export function createDelegating(needs: DelegatingNeeds) {
  const { clock, named, get, record, worktrees } = needs
  /** Each working Subagent's time limit, by its Session's id. */
  const limits = new Map<string, () => void>()

  /** Where a Subagent of `parent` works: a Worktree, if it changes files. */
  const folderFor = async (parent: Session, agent: SessionAgent) => {
    if (!worktrees || !changesFiles(agent)) return parent.project
    const made = await worktrees.open(parent.project, agent.name)
    return made?.path ?? parent.project
  }

  /** The Host stops a Subagent past its Agent's time limit. */
  const limit = (session: Session, agent: SessionAgent) => {
    if (!agent.timeLimit) return
    const cancel = clock.after(agent.timeLimit * 1000, () => {
      limits.delete(session.id)
      if (!session.report) void needs.stop(session.id, { outOfTime: true })
    })
    limits.set(session.id, cancel)
  }

  const delegate = async (parent: Session, input: Record<string, unknown>) => {
    if (parent.delegatedBy) return refused("A Subagent can't delegate.")
    const offered = await named.toDelegate(parent.project)
    const asked = briefsIn(input)
    if (!asked)
      return refused(
        "Give `subagents`: one to six of { agent, brief }, each Brief saying what to do."
      )
    const unknown = asked.find((a) => !offered.some((o) => o.name === a.agent))
    if (unknown)
      return refused(
        `There is no Agent "${unknown.agent}" to delegate to. You can delegate to:\n${agentList(offered)}`
      )
    const delegationId = String(delegations(parent).length + 1)
    // Worktrees one at a time, as git locks the repository; the Agents,
    // which take longest, all at once, well within a Tool Call's limit.
    const placed: { agent: SessionAgent; brief: string; folder: string }[] = []
    for (const { agent: name, brief } of asked) {
      const agent = offered.find((o) => o.name === name)!
      placed.push({ agent, brief, folder: await folderFor(parent, agent) })
    }
    // Opened together, so they may list in any order: each keeps its own.
    const sessions = await Promise.all(
      placed.map(({ folder, agent }, order) =>
        needs.open(folder, agent, { sessionId: parent.id, delegationId, order })
      )
    )
    const agents = new Map(sessions.map((s, i) => [s.id, placed[i]!.agent]))
    const started: DelegatedSubagent[] = sessions.map((session, i) => ({
      sessionId: session.id,
      agent: placed[i]!.agent.name,
      brief: placed[i]!.brief,
    }))
    record(parent, {
      type: "delegated",
      delegationId,
      subagents: started,
      at: clock.now(),
    })
    for (const { sessionId, brief } of started) {
      limit(get(sessionId)!, agents.get(sessionId)!)
      void needs.prompt(sessionId, brief).catch(() => {})
    }
    return { text: startedText(started), details: { delegationId } }
  }

  const merge = async (parent: Session, input: Record<string, unknown>) => {
    const subagent = get(String(input.subagent ?? ""))
    if (subagent?.delegatedBy?.sessionId !== parent.id)
      return refused("That isn't a Subagent of this Session.")
    if (!worktrees || !subagent.worktree || subagent.project === parent.project)
      return refused("That Subagent worked in this Session's folder already.")
    if (subagent.status !== "idle")
      return refused("Wait for the Subagent to settle before merging.")
    const merged = await worktrees.merge(
      subagent.project,
      parent.project,
      `${subagent.agent}: ${subagent.name ?? "its Brief"}`
    )
    if (!merged.ok) return refused(merged.error)
    record(subagent, {
      type: "merged",
      changes: merged.merged,
      at: clock.now(),
    })
    return {
      text: mergedText(
        subagent.agent ?? "The Subagent",
        parent.project,
        merged
      ),
    }
  }

  /** Each Subagent's Report, once every one of them has settled. */
  const reportsOf = (delegation: Delegated) => {
    const reports: (ReportText & { brief: string })[] = []
    for (const { sessionId, agent, brief } of delegation.subagents) {
      const session = get(sessionId)
      // A Subagent's Session deleted before it reported hands back nothing.
      const report = session
        ? session.report
        : { text: "", partial: "stopped" as const }
      if (!report) return undefined
      const worktree =
        session?.worktree && session.project !== session.worktree.repository
          ? { path: session.project, branch: session.worktree.branch }
          : undefined
      const compactions = session?.conversation.compactions
      reports.push({
        agent,
        brief,
        sessionId,
        ...report,
        ...(worktree && { worktree }),
        ...(compactions && { compactions }),
      })
    }
    return reports
  }

  /**
   * Hand back `delegationId`'s Reports, if each Subagent has settled and
   * they haven't been: as a Prompt, or only queued if `queued`.
   */
  const report = (parent: Session, delegation: Delegated, queued: boolean) => {
    if (reported(parent, delegation.delegationId)) return
    const reports = reportsOf(delegation)
    if (!reports) return
    const { delegationId } = delegation
    record(parent, {
      type: "reported",
      delegationId,
      reports: reports.map(
        ({ sessionId, agent, brief, text, partial, worktree }) => ({
          sessionId,
          agent,
          brief,
          text,
          ...(partial && { partial }),
          ...(worktree && { branch: worktree.branch }),
        })
      ),
    })
    const text = reportsPrompt(reports)
    if (queued) needs.queue(parent, text, delegationId)
    else
      void needs
        .report(parent.id, text, delegationId)
        .catch(() => needs.queue(parent, text, delegationId))
  }

  return {
    /**
     * The Agent Tools a Session in `project` receives: `catalog`'s, and
     * Delegation's while it can delegate and there is an Agent to delegate
     * to. A Subagent can't.
     */
    tools(catalog: ToolCatalog | undefined) {
      return {
        async forProject(
          project: string,
          enabledIds?: readonly string[],
          canDelegate = true
        ) {
          const own = await catalog?.forProject(project, enabledIds)
          const offered = canDelegate ? await named.toDelegate(project) : []
          if (!offered.length) return own
          const compactsAt = await Promise.all(offered.map(needs.compactsAt))
          const call: RuntimeSessionTools["call"] = async (
            id,
            name,
            input,
            signal
          ) => {
            const session = get(id)
            if (session && name === DELEGATE) return delegate(session, input)
            if (session && name === MERGE) return merge(session, input)
            if (own) return own.call(id, name, input, signal)
            return refused("Tool not offered to this Session")
          }
          return {
            tools: [
              ...(own?.tools ?? []),
              delegationTool(offered, compactsAt),
              ...(worktrees ? [mergeTool] : []),
            ],
            call,
            enabledIds: own?.enabledIds ?? [],
          }
        },
      }
    },

    /** A Session's Run settled: if it is a Subagent, it may have reported. */
    settled(session: Session) {
      limits.get(session.id)?.()
      limits.delete(session.id)
      const by = session.delegatedBy
      const parent = by && get(by.sessionId)
      const delegation =
        parent &&
        delegations(parent).find((d) => d.delegationId === by.delegationId)
      if (delegation) report(parent, delegation, false)
    },

    /**
     * After a restart: each Delegation whose Subagents have all settled
     * now, cut off or not, hands back its Reports, queued.
     */
    resume(sessions: Iterable<Session>) {
      for (const parent of sessions)
        for (const delegation of delegations(parent))
          report(parent, delegation, true)
    },

    /**
     * The Sessions as they're listed: each that delegated says what one of
     * its Subagents asks, while one waits on a Question.
     */
    listed(sessions: readonly Session[]): SessionSummary[] {
      const asking = new Map<string, string>()
      for (const session of sessions) {
        const by = session.delegatedBy
        const question = session.question?.title
        if (by && question && !asking.has(by.sessionId))
          asking.set(by.sessionId, question)
      }
      return sessions.map((session) => {
        const question = asking.get(session.id)
        return {
          ...session.summary(),
          ...(question && { subagentQuestion: question }),
        }
      })
    },
  }
}

export type Delegating = ReturnType<typeof createDelegating>

/** What the Agent is told of a merge that happened. */
function mergedText(
  agent: string,
  into: string,
  { merged, warning }: { merged: boolean; warning?: string }
) {
  if (warning)
    return merged
      ? `Merged ${agent}'s changes into ${into}. ${warning}`
      : `${agent} changed nothing. ${warning}`
  return merged
    ? `Merged ${agent}'s changes into ${into}, and removed its Worktree.`
    : `${agent} changed nothing; its Worktree is removed.`
}
