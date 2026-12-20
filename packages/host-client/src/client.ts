import {
  Results,
  type Command,
  type CommandType,
  type HostMessage,
  type ResultOf,
  type SessionSummary,
} from "@workbench/host-api"

import { Attachment } from "./attachment.ts"
import type { Link, Transport } from "./transport.ts"

/** Whether the Client can reach its Host right now. */
export type LinkStatus = "connecting" | "open" | "lost" | "closed"

export type HostClientOptions = {
  /** Milliseconds to wait before each retry; the last one repeats. */
  retry?: number[]
}

type Pending = {
  resolve(result: unknown): void
  reject(error: Error): void
  type: CommandType
}

type Listener = () => void

/**
 * A Client of one Host (adr/0001): it sends commands, keeps the Session
 * list, and keeps each Session it is attached to caught up. When the link
 * is lost it reconnects, and every attached Session catches up from the
 * last Position it saw. A reconnect is the same code path as a first open.
 */
export class HostClient {
  status: LinkStatus = "connecting"
  /** The Host's Epoch, once it has said hello. */
  epoch: string | undefined
  sessions: SessionSummary[] = []

  private link: Link | undefined
  private ready!: Promise<void>
  private markReady!: () => void
  private nextId = 0
  private readonly pending = new Map<number, Pending>()
  private readonly attached = new Map<string, Attachment>()
  private readonly listeners = new Set<Listener>()
  private readonly transport: Transport
  private readonly retry: number[]
  private attempt = 0

  constructor(
    transport: Transport,
    { retry = [100, 250, 500, 1000, 2000] }: HostClientOptions = {}
  ) {
    this.transport = transport
    this.retry = retry
    this.resetReady()
    void this.connect()
  }

  /** Hear when the link's status or the Session list changes. */
  subscribe(listener: Listener) {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Send a command and wait for the Host's answer. */
  async request<T extends CommandType>(
    command: Extract<Command, { type: T }>
  ): Promise<ResultOf<T>> {
    await this.ready
    const id = ++this.nextId
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (result: unknown) => void,
        reject,
        type: command.type,
      })
      this.link!.send({ id, command })
    })
  }

  /** Open a Session in the Project at `project`, a folder on the Host. */
  async open(project: string) {
    const { sessionId } = await this.request({ type: "open_session", project })
    return sessionId
  }

  async prompt(sessionId: string, text: string) {
    await this.request({ type: "prompt", sessionId, text })
  }

  async listSessions() {
    return (await this.request({ type: "list_sessions" })).sessions
  }

  /**
   * Stop the Host (the Stop command). It answers before it goes, and then
   * the link is lost: `close()` this Client after.
   */
  async stopHost() {
    await this.request({ type: "stop_host" })
  }

  /** Follow a Session: it catches up, then stays up to date. */
  async attach(sessionId: string) {
    const attachment = new Attachment(sessionId, this)
    await attachment.reattach()
    return attachment
  }

  /**
   * Stop for good: detach from every Session, once the Host has heard,
   * and never reconnect.
   */
  async close() {
    if (this.status === "closed") return
    if (this.status === "open")
      await Promise.allSettled(
        [...this.attached.values()].map((attachment) => attachment.detach())
      )
    this.status = "closed"
    this.link?.close()
    this.link = undefined
    this.fail("The Client closed")
    this.notify()
  }

  // ---- For Attachments ----------------------------------------------------

  /** @internal */
  follow(attachment: Attachment) {
    this.attached.set(attachment.sessionId, attachment)
  }

  /** @internal */
  unfollow(attachment: Attachment) {
    if (this.attached.get(attachment.sessionId) === attachment)
      this.attached.delete(attachment.sessionId)
  }

  // ---- The link -----------------------------------------------------------

  private async connect() {
    if (this.status === "closed") return
    try {
      this.link = await this.transport.connect({
        message: (message) => this.receive(message),
        lost: () => this.lose(),
      })
    } catch {
      return this.retryLater()
    }
    // Closed while connecting: the new link is not wanted.
    if (this.closed) this.link.close()
  }

  private get closed() {
    return this.status === "closed"
  }

  private retryLater() {
    if (this.status === "closed") return
    const wait = this.retry[Math.min(this.attempt++, this.retry.length - 1)]
    setTimeout(() => void this.connect(), wait)
  }

  private lose() {
    if (this.status === "closed") return
    this.link = undefined
    this.status = "lost"
    this.resetReady()
    this.fail("Lost the Host")
    this.notify()
    this.retryLater()
  }

  private receive(message: HostMessage) {
    switch (message.type) {
      case "hello":
        return this.hello(message.epoch)
      case "sessions":
        this.sessions = message.sessions
        return this.notify()
      case "event":
        return this.attached
          .get(message.event.sessionId)
          ?.receive(message.event)
      case "reply":
        return this.settle(message.id, (p) => {
          const parsed = Results[p.type].safeParse(message.result)
          if (parsed.success) p.resolve(parsed.data)
          else
            p.reject(
              new Error(`The Host's answer to ${p.type} is not the Host API's`)
            )
        })
      case "failed":
        return this.settle(message.id, (p) =>
          p.reject(new Error(message.error))
        )
    }
  }

  private hello(epoch: string) {
    this.epoch = epoch
    this.status = "open"
    this.attempt = 0
    this.markReady()
    this.notify()
    // Everything followed before the link was lost catches up again. If the
    // link is lost meanwhile, the next hello tries again.
    for (const attachment of this.attached.values())
      attachment.reattach().catch(() => {})
  }

  private settle(id: number, how: (pending: Pending) => void) {
    const pending = this.pending.get(id)
    this.pending.delete(id)
    if (pending) how(pending)
  }

  private fail(reason: string) {
    for (const pending of this.pending.values())
      pending.reject(new Error(reason))
    this.pending.clear()
  }

  private resetReady() {
    this.ready = new Promise((resolve) => (this.markReady = resolve))
  }

  private notify() {
    for (const listener of this.listeners) listener()
  }
}
