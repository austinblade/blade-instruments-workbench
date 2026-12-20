import type { Event, LoggedEvent, Position } from "@workbench/host-api"

/**
 * A Session's Event Log: its Events in order, each numbered by its Sequence
 * within this Host's Epoch. It keeps a window of the latest Events, so a
 * Client that was away can catch up by replay if it wasn't away too long.
 */
export class EventLog {
  private kept: LoggedEvent[] = []
  private head = 0
  readonly sessionId: string
  readonly epoch: string
  /** How many of the latest Events are kept for replay. */
  readonly window: number

  constructor(sessionId: string, epoch: string, window: number) {
    this.sessionId = sessionId
    this.epoch = epoch
    this.window = window
    if (window < 1) throw new Error("An Event Log keeps at least one Event")
  }

  append(event: Event): LoggedEvent {
    const logged: LoggedEvent = {
      sessionId: this.sessionId,
      epoch: this.epoch,
      sequence: ++this.head,
      event,
    }
    this.kept.push(logged)
    if (this.kept.length > this.window) this.kept.shift()
    return logged
  }

  /** The last Event's Position: Sequence 0 before there is one. */
  get position(): Position {
    return { epoch: this.epoch, sequence: this.head }
  }

  /**
   * What a Client at `from` missed, in order; or undefined when replay
   * can't bring it up to date: another Epoch, a Sequence this Log never
   * reached, or one older than its window.
   */
  since(from: Position): LoggedEvent[] | undefined {
    if (from.epoch !== this.epoch || from.sequence > this.head) return
    const oldest = this.kept[0]?.sequence ?? this.head + 1
    if (from.sequence + 1 < oldest) return
    return this.kept.filter((logged) => logged.sequence > from.sequence)
  }
}
