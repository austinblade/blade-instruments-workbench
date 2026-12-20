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

/**
 * One conversation with an Agent in a Project. What it is now (its
 * conversation, Status and name) is derived from its Events as they are
 * recorded, never stored apart from them.
 */
export class Session {
  private readonly log: EventLog
  private state: Conversation = emptyConversation
  private firstPrompt: string | null = null
  readonly id: string
  /** The Project's folder, as an absolute path. */
  readonly project: string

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
    if (event.type === "prompted") this.firstPrompt ??= event.text
    this.state = foldEvent(this.state, event)
    return this.log.append(event)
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

  /** A Session is named by its first Prompt. */
  get name() {
    return this.firstPrompt
  }

  summary(): SessionSummary {
    const { id, project, name, status } = this
    return { id, project, name, status }
  }

  /**
   * How a Client attaching at `from` catches up: by replay when it can,
   * else from the conversation as it stands.
   */
  catchUp(from: Position | undefined): CatchUp {
    const missed = from && this.log.since(from)
    if (missed) return { kind: "replay", events: missed }
    return {
      kind: "fresh",
      position: this.log.position,
      conversation: this.state,
    }
  }
}
