import {
  ClientMessage,
  emptyConversation,
  foldEvent,
  type CatchUp,
  type Command,
  type Conversation,
  type Event,
  type HostEndpoint,
  type HostMessage,
  type LoggedEvent,
  type SessionSummary,
} from "@workbench/host-api"

import { FakeAccounts } from "./fake-accounts"

/*
 * A Host for the `@web` Seam: it speaks the Host API, typed by host-api and
 * checked on every message, and keeps each Session's Event Log in memory.
 * Its Agent is scripted in the workbench's words, as the Fake Runtime's is,
 * and so are its Accounts (fake-accounts.ts).
 * The Workbench reaches it through host-client's in-memory transport, so
 * everything above the transport is the real Client.
 */

type Kept = {
  summary: SessionSummary
  log: LoggedEvent[]
  conversation: Conversation
  /** Where the Agent waits to be let reply, if it does. */
  release?: () => void
}

type Script = { parts: string[]; pause: "none" | "between" }

export class FakeHost implements HostEndpoint {
  readonly epoch = "web-epoch"
  /** The home `~` means on this Host. */
  readonly home = "/Users/person"
  private readonly sessions = new Map<string, Kept>()
  private readonly sends = new Set<(message: HostMessage) => void>()
  private readonly followers = new Map<string, Set<(m: HostMessage) => void>>()
  private readonly scripts: Script[] = []
  private ids = 0
  /** Its Model Providers, and which it is signed in to. */
  readonly accounts = new FakeAccounts(() => this.broadcastProviders())

  // ---- What a Scenario says ------------------------------------------------

  /** A Session in the Project at `path`, as if a Client had opened it. */
  openSession(path: string) {
    const id = `session-${++this.ids}`
    const project = path.replace(/^~(?=\/|$)/, this.home)
    this.sessions.set(id, {
      summary: { id, project, name: null, status: "idle" },
      log: [],
      conversation: emptyConversation,
    })
    this.record(id, { type: "opened", project })
    this.broadcast()
    return id
  }

  /** The Agent's reply to the next Prompt, part by part. */
  willReply(parts: string[], pause: Script["pause"] = "none") {
    this.scripts.push({ parts, pause })
  }

  /** The Agent goes on from where it waits. */
  letReply() {
    for (const kept of this.sessions.values()) {
      const release = kept.release
      kept.release = undefined
      release?.()
    }
  }

  get waiting() {
    return [...this.sessions.values()].some((kept) => kept.release)
  }

  // ---- The Host API ----------------------------------------------------------

  connect(send: (message: HostMessage) => void) {
    this.sends.add(send)
    send({ type: "hello", epoch: this.epoch })
    send({ type: "sessions", sessions: this.list() })
    send({ type: "providers", providers: this.accounts.list })
    const following = new Set<string>()
    return {
      receive: (raw: unknown) => {
        const { id, command } = ClientMessage.parse(raw)
        this.run(command, send, following).then(
          (result) => send({ type: "reply", id, result }),
          (error: Error) => send({ type: "failed", id, error: error.message })
        )
      },
      close: () => {
        this.sends.delete(send)
        for (const sessionId of following)
          this.followers.get(sessionId)?.delete(send)
      },
    }
  }

  private async run(
    command: Command,
    send: (message: HostMessage) => void,
    following: Set<string>
  ): Promise<unknown> {
    switch (command.type) {
      case "open_session":
        return { sessionId: this.openSession(command.project) }
      case "list_sessions":
        return { sessions: this.list() }
      case "prompt":
        this.prompt(command.sessionId, command.text)
        return {}
      case "attach": {
        const followers = this.followers.get(command.sessionId) ?? new Set()
        this.followers.set(command.sessionId, followers.add(send))
        following.add(command.sessionId)
        return this.catchUp(command.sessionId)
      }
      case "detach":
        this.followers.get(command.sessionId)?.delete(send)
        following.delete(command.sessionId)
        return {}
      default:
        return this.runAccounts(command, send)
    }
  }

  private runAccounts(command: Command, send: (message: HostMessage) => void) {
    switch (command.type) {
      case "list_providers":
        return { providers: this.accounts.list }
      case "sign_in":
        return {
          signIn: this.accounts.signIn(command.provider, command.using, send),
        }
      case "answer_sign_in":
        this.accounts.answer(command.signInId, command.code)
        return {}
      case "cancel_sign_in":
        this.accounts.cancel(command.signInId)
        return {}
      case "sign_out":
        this.accounts.signOut(command.provider)
        return {}
    }
  }

  private catchUp(sessionId: string): CatchUp {
    const kept = this.find(sessionId)
    return {
      kind: "fresh",
      position: { epoch: this.epoch, sequence: kept.log.length },
      conversation: kept.conversation,
    }
  }

  // ---- The Agent ---------------------------------------------------------------

  private prompt(sessionId: string, text: string) {
    const kept = this.find(sessionId)
    if (kept.conversation.status === "working")
      throw new Error(
        "The Agent is working. You can send when the Run settles."
      )
    const script = this.scripts.shift() ?? { parts: ["Done."], pause: "none" }
    this.record(sessionId, { type: "prompted", text })
    this.record(sessionId, { type: "run_started" })
    void this.reply(sessionId, script)
  }

  private async reply(sessionId: string, { parts, pause }: Script) {
    const kept = this.find(sessionId)
    for (const [i, text] of parts.entries()) {
      if (pause === "between" && i > 0)
        await new Promise<void>((release) => (kept.release = release))
      await new Promise((later) => setTimeout(later, 0))
      this.record(sessionId, { type: "message_text", messageId: `m${i}`, text })
    }
    this.record(sessionId, { type: "run_settled" })
  }

  // ---- The Event Log -----------------------------------------------------------

  private record(sessionId: string, event: Event) {
    const kept = this.find(sessionId)
    const logged: LoggedEvent = {
      sessionId,
      epoch: this.epoch,
      sequence: kept.log.length + 1,
      event,
    }
    kept.log.push(logged)
    kept.conversation = foldEvent(kept.conversation, event)
    if (event.type === "prompted") kept.summary.name ??= event.text
    kept.summary.status = kept.conversation.status
    for (const send of this.followers.get(sessionId) ?? [])
      send({ type: "event", event: logged })
    if (event.type !== "message_text") this.broadcast()
  }

  private list() {
    return [...this.sessions.values()].map((kept) => ({ ...kept.summary }))
  }

  private broadcastProviders() {
    for (const send of this.sends)
      send({ type: "providers", providers: this.accounts.list })
  }

  private broadcast() {
    for (const send of this.sends)
      send({ type: "sessions", sessions: this.list() })
  }

  private find(sessionId: string) {
    const kept = this.sessions.get(sessionId)
    if (!kept) throw new Error(`There is no Session ${sessionId} on this Host`)
    return kept
  }
}
