import {
  emptyConversation,
  foldEvent,
  isProgress,
  type CatchUp,
  type Conversation,
  type LoggedEvent,
  type Position,
} from "@workbench/host-api"

type Listener = () => void

/** What a Hold needs of the Client it belongs to. */
export type Attaching = {
  readonly status: string
  request(command: {
    type: "attach"
    sessionId: string
    from?: Position
  }): Promise<CatchUp>
  request(command: { type: "detach"; sessionId: string }): Promise<object>
  follow(hold: Hold): void
  /** Whether it was the last Hold following its Session. */
  unfollow(hold: Hold): boolean
}

/**
 * A Client's hold on one Session: its conversation, and the Position of the
 * last Event it saw. Detaching keeps both, so reattaching asks only for
 * what was missed since.
 */
export class Hold {
  conversation: Conversation = emptyConversation
  /** The last Event seen; undefined until the first catch-up. */
  position: Position | undefined
  /** The latest catch-up, as the Host sent it: a replay or a fresh state. */
  lastCatchUp: CatchUp | undefined
  following = false

  private catchingUp = false
  private early: LoggedEvent[] = []
  private readonly listeners = new Set<Listener>()
  private readonly eventListeners = new Set<(event: LoggedEvent) => void>()

  readonly sessionId: string
  private readonly client: Attaching

  constructor(sessionId: string, client: Attaching) {
    this.sessionId = sessionId
    this.client = client
  }

  /** Hear whenever the conversation changes. */
  subscribe(listener: Listener) {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Hear each Event as it is taken in, replayed or live. */
  onEvent(listener: (event: LoggedEvent) => void) {
    this.eventListeners.add(listener)
    return () => void this.eventListeners.delete(listener)
  }

  /** Follow again, from the last Position seen. */
  async reattach() {
    this.client.follow(this)
    this.following = true
    this.catchingUp = true
    try {
      const catchUp = await this.client.request({
        type: "attach",
        sessionId: this.sessionId,
        from: this.position,
      })
      this.catchUp(catchUp)
    } finally {
      this.catchingUp = false
    }
    const early = this.early
    this.early = []
    for (const event of early) this.receive(event)
  }

  /**
   * Stop following. The Session keeps running on the Host, and the Host
   * keeps sending its Events while another Hold follows it.
   */
  async detach() {
    if (!this.following) return
    this.following = false
    const last = this.client.unfollow(this)
    if (last && this.client.status === "open")
      await this.client.request({ type: "detach", sessionId: this.sessionId })
  }

  /** @internal An Event the Host pushed. */
  receive(event: LoggedEvent) {
    if (this.catchingUp) return void this.early.push(event)
    const at = this.position
    if (!at || event.epoch !== at.epoch || event.sequence > at.sequence + 1)
      return void this.reattach().catch(() => {})
    if (event.sequence === at.sequence + 1) this.take(event)
    // Progress comes at the Position of the last Event kept, and moves on
    // none: a replay from there won't have it, and needn't.
    else if (event.sequence === at.sequence && isProgress(event.event))
      this.hear(event)
  }

  /** Progress: the conversation takes it, but the Position stays. */
  private hear(event: LoggedEvent) {
    this.conversation = foldEvent(this.conversation, event.event)
    this.notify()
  }

  private catchUp(catchUp: CatchUp) {
    this.lastCatchUp = catchUp
    if (catchUp.kind === "fresh") {
      this.conversation = catchUp.conversation
      this.position = catchUp.position
      return this.notify()
    }
    for (const event of catchUp.events)
      if (!this.position || event.sequence > this.position.sequence)
        this.take(event)
      // Progress a replay carries comes at the Position it ends on.
      else if (
        event.sequence === this.position.sequence &&
        isProgress(event.event)
      )
        this.hear(event)
  }

  private take(event: LoggedEvent) {
    this.conversation = foldEvent(this.conversation, event.event)
    this.position = { epoch: event.epoch, sequence: event.sequence }
    for (const listener of this.eventListeners) listener(event)
    this.notify()
  }

  private notify() {
    for (const listener of this.listeners) listener()
  }
}
