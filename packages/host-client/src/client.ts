import {
  Results,
  signInEnded,
  type Command,
  type CommandType,
  type HostMessage,
  type ModelChoice,
  type ModelProvider,
  type ResultOf,
  type SessionSummary,
  type Waiting,
  type SignIn,
  type SignInUsing,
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
  /** Every Model Provider, and which the Host is signed in to; undefined until it says. */
  providers: ModelProvider[] | undefined
  /** The Sign-ins this Client started, by id, each as of its latest step. */
  signIns: Readonly<Record<string, SignIn>> = {}

  private link: Link | undefined
  private ready!: Promise<void>
  private markReady!: () => void
  private nextId = 0
  private readonly pending = new Map<number, Pending>()
  /** Every Attachment following each Session; the Host sees one follow. */
  private readonly attached = new Map<string, Set<Attachment>>()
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

  /**
   * Open a Session in the Project at `project`, a folder on the Host, on
   * `model` or else the Default Model.
   */
  async open(project: string, model?: ModelChoice) {
    const { sessionId } = await this.request({
      type: "open_session",
      project,
      model,
    })
    return sessionId
  }

  /** Run a Session on `model` from its next model request. */
  async chooseModel(sessionId: string, model: ModelChoice) {
    return (await this.request({ type: "choose_model", sessionId, model }))
      .model
  }

  /** The Models there are to choose from, and the Default Model. */
  listModels() {
    return this.request({ type: "list_models" })
  }

  /** New Sessions run on `model`; open ones don't change. */
  async saveDefaultModel(model: ModelChoice) {
    await this.request({ type: "save_default_model", model })
  }

  /**
   * Ask a Session's Agent something. While it works, the Prompt steers, or
   * waits for the Run to settle if `waiting` is "queue".
   */
  async prompt(sessionId: string, text: string, waiting?: Waiting) {
    await this.request({ type: "prompt", sessionId, text, waiting })
  }

  /** Remove a Waiting Prompt before it is delivered. */
  async removePrompt(sessionId: string, promptId: string) {
    await this.request({ type: "remove_prompt", sessionId, promptId })
  }

  /** Stop a Session's Run. Its Waiting Prompts come back, in order. */
  async stopRun(sessionId: string) {
    return (await this.request({ type: "stop_run", sessionId })).returned
  }

  /** Answer the Question a Session's Agent waits on. The first answer wins. */
  async answerQuestion(sessionId: string, questionId: string, answer: string) {
    await this.request({
      type: "answer_question",
      sessionId,
      questionId,
      answer,
    })
  }

  /** Close the Question a Session's Agent waits on, giving it no answer. */
  async dismissQuestion(sessionId: string, questionId: string) {
    await this.request({ type: "dismiss_question", sessionId, questionId })
  }

  async listSessions() {
    return (await this.request({ type: "list_sessions" })).sessions
  }

  /** Name a Session. Its first Prompt no longer names it. */
  async renameSession(sessionId: string, name: string) {
    await this.request({ type: "rename_session", sessionId, name })
  }

  async pinSession(sessionId: string, pinned: boolean) {
    await this.request({ type: "pin_session", sessionId, pinned })
  }

  /** Archive a Session, stopping its Run and unpinning it; or restore it. */
  async archiveSession(sessionId: string, archived: boolean) {
    await this.request({ type: "archive_session", sessionId, archived })
  }

  /** Delete a Session from the Host for good. */
  async deleteSession(sessionId: string) {
    await this.request({ type: "delete_session", sessionId })
  }

  async archiveProject(project: string) {
    await this.request({ type: "archive_project", project })
  }

  /** Delete every Session in a Project. Its folder is never touched. */
  async deleteProject(project: string) {
    await this.request({ type: "delete_project", project })
  }

  /** Say a person read a Session: what it finished is no longer unread. */
  async readSession(sessionId: string) {
    await this.request({ type: "read_session", sessionId })
  }

  async listProviders() {
    return (await this.request({ type: "list_providers" })).providers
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

  /** A code the person pasted back from the provider's page. */
  async answerSignIn(signInId: string, code: string) {
    await this.request({ type: "answer_sign_in", signInId, code })
  }

  async cancelSignIn(signInId: string) {
    await this.request({ type: "cancel_sign_in", signInId })
  }

  async signOut(provider: string) {
    await this.request({ type: "sign_out", provider })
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
        [...this.attached.values()]
          .flatMap((set) => [...set])
          .map((attachment) => attachment.detach())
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
    const following = this.attached.get(attachment.sessionId) ?? new Set()
    this.attached.set(attachment.sessionId, following.add(attachment))
  }

  /**
   * @internal Whether `attachment` was the last to follow its Session, so
   * the Host should hear it is no longer followed.
   */
  unfollow(attachment: Attachment) {
    const following = this.attached.get(attachment.sessionId)
    if (!following?.delete(attachment)) return false
    if (following.size > 0) return false
    this.attached.delete(attachment.sessionId)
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
      case "event":
        for (const attachment of this.attached.get(message.event.sessionId) ??
          [])
          attachment.receive(message.event)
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
      for (const attachment of following) attachment.reattach().catch(() => {})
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
