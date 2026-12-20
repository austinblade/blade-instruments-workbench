import { FakeAccounts, type FakeAccountsOptions } from "./fake-accounts.ts"
import type {
  AgentEvent,
  AgentRuntime,
  Capabilities,
  RuntimeSession,
  SignInRequest,
  SignInStep,
  Unsubscribe,
} from "./port.ts"

/*
 * The Fake Runtime: an Adapter scripted in the workbench's words, for tests
 * and for a Host with no real runtime yet. It passes the Contract Suite like
 * any other Adapter.
 *
 *   fake.willReply(["I'll add the flag.", "Done."])        replies at once
 *   fake.willReply(["Done."], { pause: "before" })          when I let it
 *   fake.letReply()                                         and now I do
 *
 * Its Accounts are fake-accounts.ts's. Each Session's Agent can use what
 * was signed in to when it last took up the Accounts: at once when it is
 * waiting, and when its Run settles if it is working, as a real Agent that
 * has to restart to see a new Credential does.
 */

/** One piece of a reply: a Message's text, or a Tool Call. */
export type ReplyPart =
  string | { tool: string; target: string; output?: string; failed?: boolean }

/**
 * Where the Agent waits for `letReply()`: before it writes anything, between
 * each part of its reply, or nowhere.
 */
export type Pause = "none" | "before" | "between"

export type FakeRuntimeOptions = FakeAccountsOptions & {
  /** The reply to a Prompt nothing was scripted for. */
  reply?: (prompt: string) => ReplyPart[]
  /** Milliseconds between the words of a Message, so it visibly streams. */
  wordDelay?: number
}

type Script = { parts: ReplyPart[]; pause: Pause }

type Kept = RuntimeSession & {
  listeners: Set<(event: AgentEvent) => void>
  run?: { stopped: boolean; release?: () => void }
  /** The Model Providers its Agent can use, as of when it last took them up. */
  usable: string[]
}

const DEFAULT_REPLY = () => ["Done."]

export class FakeRuntime implements AgentRuntime {
  readonly capabilities: Capabilities = { steer: false }
  private readonly sessions = new Map<string, Kept>()
  private readonly scripts: Script[] = []
  private readonly options: Required<
    Pick<FakeRuntimeOptions, "reply" | "wordDelay">
  >
  private readonly accounts: FakeAccounts
  private ids = 0

  constructor(options: FakeRuntimeOptions = {}) {
    this.options = {
      reply: options.reply ?? DEFAULT_REPLY,
      wordDelay: options.wordDelay ?? 0,
    }
    // A waiting Agent takes up the Accounts as they change; a working one
    // when it settles (`settle`).
    this.accounts = new FakeAccounts(options, () => {
      for (const session of this.sessions.values())
        if (!session.run) session.usable = this.accounts.signedIn
    })
  }

  /** Every browser or device code Sign-in waiting on the person finishes. */
  finishOnProvidersSite() {
    this.accounts.finishOnProvidersSite()
  }

  /** The Agent's reply to the next Prompt. Scripts queue, in order. */
  willReply(parts: ReplyPart[], { pause = "none" }: { pause?: Pause } = {}) {
    this.scripts.push({ parts, pause })
  }

  /** The Agent goes on from where it is waiting, in every Session. */
  letReply() {
    for (const session of this.sessions.values()) {
      const release = session.run?.release
      if (release) {
        session.run!.release = undefined
        release()
      }
    }
  }

  /** Whether an Agent is waiting to be let reply. */
  get waiting() {
    return [...this.sessions.values()].some((s) => s.run?.release)
  }

  async open(directory: string): Promise<RuntimeSession> {
    const id = `fake-${++this.ids}`
    this.sessions.set(id, {
      id,
      directory,
      listeners: new Set(),
      usable: this.accounts.signedIn,
    })
    return { id, directory }
  }

  async prompt(sessionId: string, text: string) {
    const session = this.find(sessionId)
    if (session.run)
      throw new Error("The Agent is working: steering is not supported")
    const script = this.scripts.shift() ?? {
      parts: this.options.reply(text),
      pause: "none" as const,
    }
    session.run = { stopped: false }
    this.emit(session, { type: "run_started" })
    void this.work(session, script)
  }

  async stop(sessionId: string) {
    const session = this.find(sessionId)
    if (!session.run) return
    session.run.stopped = true
    session.run.release?.()
    this.settle(session)
  }

  events(
    sessionId: string,
    listener: (event: AgentEvent) => void
  ): Unsubscribe {
    const { listeners } = this.find(sessionId)
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }

  async list() {
    return [...this.sessions.values()].map(({ id, directory }) => ({
      id,
      directory,
    }))
  }

  // ---- Accounts ------------------------------------------------------------

  async providers() {
    return this.accounts.providers()
  }

  signIn(
    providerId: string,
    request: SignInRequest,
    step: (step: SignInStep) => void
  ) {
    return this.accounts.signIn(providerId, request, step)
  }

  async signOut(providerId: string) {
    this.accounts.signOut(providerId)
  }

  async usableBy(sessionId: string) {
    return [...this.find(sessionId).usable]
  }

  // ---- The Agent at work -------------------------------------------------

  private async work(session: Kept, { parts, pause }: Script) {
    const run = session.run!
    let messages = 0
    for (const [i, part] of parts.entries()) {
      if (pause === "before" ? i === 0 : pause === "between" && i > 0)
        await new Promise<void>((release) => (run.release = release))
      if (run.stopped) return
      if (typeof part === "string")
        await this.write(session, `m${++messages}`, part)
      else await this.useTool(session, `t${i}`, part)
      if (run.stopped) return
    }
    if (!run.stopped) this.settle(session)
  }

  private async write(session: Kept, id: string, text: string) {
    const messageId = `${session.id}-${id}-${++this.ids}`
    for (const word of text.match(/\S+\s*/g) ?? [text]) {
      await sleep(this.options.wordDelay)
      if (session.run?.stopped) return
      this.emit(session, { type: "message_text", messageId, text: word })
    }
  }

  private async useTool(
    session: Kept,
    toolCallId: string,
    part: Exclude<ReplyPart, string>
  ) {
    const id = `${session.id}-${toolCallId}-${++this.ids}`
    this.emit(session, {
      type: "tool_call_started",
      toolCallId: id,
      name: part.tool,
      target: part.target,
    })
    await sleep(this.options.wordDelay * 4)
    this.emit(session, {
      type: "tool_call_ended",
      toolCallId: id,
      output: part.output,
      failed: part.failed ?? false,
    })
  }

  private settle(session: Kept) {
    session.run = undefined
    session.usable = this.accounts.signedIn
    this.emit(session, { type: "run_settled" })
  }

  private emit(session: Kept, event: AgentEvent) {
    for (const listener of session.listeners) listener(event)
  }

  private find(sessionId: string) {
    const session = this.sessions.get(sessionId)
    if (!session) throw new Error(`No Session ${sessionId}`)
    return session
  }
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
