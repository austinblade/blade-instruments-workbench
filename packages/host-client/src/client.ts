import {
  Results,
  signInEnded,
  type Command,
  type CommandType,
  type HostMessage,
  type ModelProvider,
  type ResultOf,
  type SessionSummary,
  type SignIn,
  type SignInUsing,
} from "@workbench/host-api"

import { HostCommands } from "./commands.ts"
import { Hold } from "./hold.ts"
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
type TerminalOutputListener = (terminalId: string, data: string) => void
type TerminalExitListener = (terminalId: string, code: number | null) => void

/**
 * A Client of one Host (adr/0001): it sends commands, keeps the Session
 * list, and keeps each Session it is attached to caught up. When the link
 * is lost it reconnects, and every attached Session catches up from the
 * last Position it saw. A reconnect is the same code path as a first open.
 */
export class HostClient extends HostCommands {
  status: LinkStatus = "connecting"
  /** The Host's Epoch, once it has said hello. */
  epoch: string | undefined
  sessions: SessionSummary[] = []
  /** Every Model Provider, and which the Host is signed in to; undefined until it says. */
  providers: ModelProvider[] | undefined
  /** The Sign-ins this Client started, by id, each as of its latest step. */
  signIns: Readonly<Record<string, SignIn>> = {}

  private link: Link | undefined
  private ready!: Promise<void>
  private markReady!: () => void
  private nextId = 0
  private readonly pending = new Map<number, Pending>()
  /** Every Hold following each Session; the Host sees one follow. */
  private readonly attached = new Map<string, Set<Hold>>()
  private readonly listeners = new Set<Listener>()
  private readonly terminalOutputListeners = new Set<TerminalOutputListener>()
  private readonly terminalExitListeners = new Set<TerminalExitListener>()
  private readonly transport: Transport
  private readonly retry: number[]
  private attempt = 0

  constructor(
    transport: Transport,
    { retry = [100, 250, 500, 1000, 2000] }: HostClientOptions = {}
  ) {
    super()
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

  /** Hear live output chunks for Terminals this Client attached to. */
  onTerminalOutput(listener: TerminalOutputListener) {
    this.terminalOutputListeners.add(listener)
    return () => void this.terminalOutputListeners.delete(listener)
  }

  /** Hear when an attached Terminal's shell exits. */
  onTerminalExited(listener: TerminalExitListener) {
    this.terminalExitListeners.add(listener)
    return () => void this.terminalExitListeners.delete(listener)
  }

  /** Send a command and wait for the Host's answer. */
  override async request<T extends CommandType>(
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

  /**
   * Start signing in to `provider`. The Sign-in's steps arrive in
   * `signIns`, under the id this returns.
   */
  async signIn(provider: string, using: SignInUsing) {
    const { signIn } = await this.request({ type: "sign_in", provider, using })
    // Its later steps may have come first; they win.
    if (!this.signIns[signIn.id]) {
      this.keepSignIn(signIn)
      this.notify()
    }
    return signIn.id
  }

  /** Follow a Session: it catches up, then stays up to date. */
  async attach(sessionId: string) {
    const hold = new Hold(sessionId, this)
    await hold.reattach()
    return hold
  }

  /**
   * Stop for good: detach from every Session, once the Host has heard,
   * and never reconnect.
   */
  async close() {
    if (this.status === "closed") return
    if (this.status === "open")
      await Promise.allSettled(
        [...this.attached.values()]
          .flatMap((set) => [...set])
          .map((hold) => hold.detach())
      )
    this.status = "closed"
    this.link?.close()
    this.link = undefined
    this.fail("The Client closed")
    this.notify()
  }

  // ---- For Holds ----------------------------------------------------

  /** @internal */
  follow(hold: Hold) {
    const following = this.attached.get(hold.sessionId) ?? new Set()
    this.attached.set(hold.sessionId, following.add(hold))
  }

  /**
   * @internal Whether `hold` was the last to follow its Session, so
   * the Host should hear it is no longer followed.
   */
  unfollow(hold: Hold) {
    const following = this.attached.get(hold.sessionId)
    if (!following?.delete(hold)) return false
    if (following.size > 0) return false
    this.attached.delete(hold.sessionId)
    return true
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
    // The Host cancels a Sign-in whose Client goes.
    for (const signIn of Object.values(this.signIns))
      if (!signInEnded(signIn))
        this.keepSignIn({
          ...signIn,
          step: { kind: "failed", error: "Lost the Host while signing in" },
        })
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
      case "providers":
        this.providers = message.providers
        return this.notify()
      case "sign_in":
        this.keepSignIn(message.signIn)
        return this.notify()
      case "terminal_output":
        for (const listener of this.terminalOutputListeners)
          listener(message.terminalId, message.data)
        return
      case "terminal_exited":
        for (const listener of this.terminalExitListeners)
          listener(message.terminalId, message.code)
        return
      case "event":
        for (const hold of this.attached.get(message.event.sessionId) ?? [])
          hold.receive(message.event)
        return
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
    for (const following of this.attached.values())
      for (const hold of following) hold.reattach().catch(() => {})
  }

  private keepSignIn(signIn: SignIn) {
    this.signIns = { ...this.signIns, [signIn.id]: signIn }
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
