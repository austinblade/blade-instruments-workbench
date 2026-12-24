import {
  emptyConversation,
  foldEvent,
  type CatchUp,
  type Conversation,
  type Event,
  type LoggedEvent,
  type Position,
  type SessionSummary,
} from "@workbench/host-api"

import { EventLog } from "./event-log.ts"
import { reportOf } from "./report.ts"

/** How long the start of a Report is, as a Subagent is listed. */
const EXCERPT = 200

/**
 * One conversation with an Agent in a Project. What it is now (its
 * conversation, Status, name, and how the Rail lists it) is derived from
 * its Events as they are recorded, never stored apart from them.
 */
export class Session {
  private readonly log: EventLog
  private readonly events: Event[] = []
  private state: Conversation = emptyConversation
  private firstPrompt: string | null = null
  private given: string | null = null
  private title: { name: string; at: number } | null = null
  private inherited: string | null = null
  private parent: string | undefined
  private listing = {
    pinned: false,
    archived: false,
    activeAt: 0,
    unread: false,
  }
  readonly id: string
  /** The Project's folder, as an absolute path, symlinks followed once placed. */
  project: string
  /** If that folder is a Worktree, its repository and branch. */
  worktree: SessionSummary["worktree"]

  constructor(
    id: string,
    project: string,
    epoch: string,
    replayWindow: number
  ) {
    this.id = id
    this.project = project
    this.log = new EventLog(id, epoch, replayWindow)
  }

  record(event: Event): LoggedEvent {
    this.events.push(event)
    this.call(event)
    this.list(event)
    this.state = foldEvent(this.state, event)
    return this.log.append(event)
  }

  /** Every kept Event recorded on this Session, in order. */
  get history(): readonly Event[] {
    return this.events
  }

  /** The folded Conversation as it stands. */
  get conversation(): Conversation {
    return this.state
  }

  /**
   * Progress, not kept: the conversation has it, but the Event Log doesn't.
   * It is told at the Position of the last Event kept.
   */
  pass(event: Event): LoggedEvent {
    this.state = foldEvent(this.state, event)
    const { epoch, sequence } = this.log.position
    return { sessionId: this.id, epoch, sequence, event }
  }

  /** The Progress it has that isn't kept: each running Tool Call's output. */
  get progress(): Event[] {
    return this.state.items.flatMap((item) =>
      item.kind === "tool_call" && item.state === "running" && item.output
        ? [
            {
              type: "tool_call_output",
              toolCallId: item.id,
              output: item.output,
            },
          ]
        : []
    )
  }

  /**
   * The Suggested Prompt it offers, if any, as Progress told now: a
   * replay carries it, though the Event Log doesn't.
   */
  private suggestedNow(): LoggedEvent[] {
    const text = this.state.suggested
    if (text === undefined) return []
    const { epoch, sequence } = this.log.position
    const event: Event = { type: "prompt_suggested", text }
    return [{ sessionId: this.id, epoch, sequence, event }]
  }

  get status() {
    return this.state.status
  }

  /** What it runs on, if anything yet. */
  get model() {
    return this.state.model
  }

  /** Its Waiting Prompts, in the order they were sent. */
  get waiting() {
    return this.state.waiting
  }

  /** The Question its Agent waits on, if any. */
  get question() {
    return this.state.question
  }

  /**
   * A Session is named by its first Prompt, until its Agent gives it a
   * Title; a name a person gave it wins over both. A Fork with no Prompt
   * yet carries the name of the Session it came from.
   */
  get name() {
    return this.given ?? this.title?.name ?? this.firstPrompt ?? this.inherited
  }

  /** The Title its Agent gave it, and when; null until it has. */
  get titled() {
    return this.title
  }

  /** Whether a person named it. */
  get renamed() {
    return this.given !== null
  }

  get pinned() {
    return this.listing.pinned
  }

  get archived() {
    return this.listing.archived
  }

  get unread() {
    return this.listing.unread
  }

  get enabledExtensions() {
    const opened = this.events[0]
    return opened?.type === "opened" ? opened.enabledExtensions : undefined
  }

  /** The Named Agent its Agent is, if not the Default Agent. */
  get agent() {
    const opened = this.events[0]
    return opened?.type === "opened" ? opened.agent : undefined
  }

  /** A Subagent's: the Session that delegated to it, and its Delegation. */
  get delegatedBy() {
    const opened = this.events[0]
    return opened?.type === "opened" ? opened.delegatedBy : undefined
  }

  /** A Subagent's Report, once the Run on its Brief has settled. */
  get report() {
    return this.delegatedBy ? reportOf(this.events) : undefined
  }

  /** How a Subagent is listed: its Brief, and the start of its Report. */
  private subagent(): SessionSummary["subagent"] {
    const by = this.delegatedBy
    const opened = this.events[0]
    if (!by || opened?.type !== "opened") return undefined
    const at = opened.at ?? 0
    const report = this.report
    return {
      delegatedBy: by.sessionId,
      delegationId: by.delegationId,
      ...(by.order !== undefined && { order: by.order }),
      brief: this.firstPrompt ?? "",
      at,
      ...(report && {
        report: {
          excerpt: report.text.slice(0, EXCERPT),
          ...(report.partial && { partial: report.partial }),
          at: report.at ?? at,
        },
      }),
      ...(this.merged !== undefined && { merged: this.merged }),
    }
  }

  /** Whether its parent's Agent merged its Worktree, with changes or none. */
  private get merged() {
    const merged = this.events.findLast(
      (e): e is Extract<Event, { type: "merged" }> => e.type === "merged"
    )
    return merged?.changes
  }

  summary(): SessionSummary {
    const { id, project, name, status } = this
    const question = this.question?.title ?? null
    return {
      id,
      project,
      ...(this.worktree && { worktree: { ...this.worktree } }),
      ...(this.enabledExtensions && {
        enabledExtensions: this.enabledExtensions,
      }),
      name,
      status,
      question,
      ...(this.parent ? { forkedFrom: this.parent } : {}),
      ...(this.agent && { agent: this.agent }),
      ...(this.model && { model: this.model }),
      ...(this.delegatedBy && { subagent: this.subagent() }),
      ...(Object.keys(this.state.usage).length > 0 && {
        usage: { ...this.state.usage },
      }),
      ...(this.state.compactions && { compactions: this.state.compactions }),
      ...this.listing,
    }
  }

  /** Whether its Agent compacts automatically: unless a person stopped it. */
  get compactsAutomatically() {
    return this.state.compactsAutomatically !== false
  }

  /** Whether its Agent is compacting its context now. */
  get compacting() {
    return this.state.compaction?.state === "compacting"
  }

  /** Whether it is in `project`'s folder, or in a Worktree of it. */
  isIn(project: string) {
    return this.project === project || this.worktree?.repository === project
  }

  /** What `event` changes in what names it (`name`). */
  private call(event: Event) {
    switch (event.type) {
      case "opened":
        this.inherited = event.name ?? null
        return
      case "prompted":
        this.firstPrompt ??= event.text
        return
      case "titled":
        this.title = { name: event.title, at: event.at ?? 0 }
        return
      case "renamed":
        this.given = event.name
    }
  }

  /** What `event` changes in how the Rail lists it. */
  private list(event: Event) {
    const { listing } = this
    switch (event.type) {
      case "prompted":
        listing.activeAt = event.at ?? listing.activeAt
        return
      case "opened":
        this.parent = event.forkedFrom
        listing.activeAt = event.at ?? listing.activeAt
        return
      case "pinned":
        listing.pinned = event.pinned
        return
      case "archived":
        listing.archived = event.archived
        return
      // A Run that finished on its own is news; one a person stopped, or
      // the Host's restart interrupted, isn't.
      case "run_settled":
        listing.unread ||= !event.stopped && !event.interrupted
        return
      case "read":
        listing.unread = false
    }
  }

  /**
   * How a Client attaching at `from` catches up: by replay when it can,
   * else from the conversation as it stands.
   */
  catchUp(from: Position | undefined): CatchUp {
    const missed = from && this.log.since(from)
    if (missed)
      return { kind: "replay", events: [...missed, ...this.suggestedNow()] }
    return {
      kind: "fresh",
      position: this.log.position,
      conversation: this.state,
    }
  }
}
