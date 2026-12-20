import { FakeAccounts, type FakeAccountsOptions } from "./fake-accounts.ts"
import { FakeModels, type FakeModel } from "./fake-models.ts"
import type {
  Answered,
  Ask,
  ModelRequest,
  Pause,
  Received,
  ReplyPart,
  Script,
} from "./fake-script.ts"
import type {
  AgentEvent,
  AgentRuntime,
  Capabilities,
  ModelChoice,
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
 *   fake.letReply(["Steered."])                             with this instead
 *
 * A steer waits until the Agent's next step: before the next part of its
 * reply, or before it settles. `received` is everything it read.
 *
 *   fake.willReply([{ ask: { title: "Run it?", kind: "yes_no" } }, "Ran."])
 *
 * asks a Question and waits for its answer, or for its time limit, before
 * the rest; `then` makes the rest from the answer. `answers` is what every
 * Question was answered with.
 *
 * Each step of a Run is a model request, on whatever the Session runs on
 * at that moment: `requests` lists them. `offers` scripts a provider's
 * Models (fake-models.ts), and `reportUsage` what a Session has used.
 *
 * It remembers nothing between instances, as a Host restart makes a new
 * one, but it resumes any Session by its id: `resumed` lists them. Set
 * `resumes` false for one that can't.
 *
 * Its Accounts are fake-accounts.ts's. Each Session's Agent can use what
 * was signed in to when it last took up the Accounts: at once when it is
 * waiting, and when its Run settles if it is working, as a real Agent that
 * has to restart to see a new Credential does.
 */

type Run = {
  stopped: boolean
  release?: () => void
  /** What is left of its reply. */
  rest: ReplyPart[]
  /** Steers it hasn't read yet. */
  steers: string[]
  /** The Question it waits on, and how to give it its answer. */
  asking?: { id: string; answer(answer: string | undefined): void }
}

type Kept = RuntimeSession & {
  model: ModelChoice | null
  listeners: Set<(event: AgentEvent) => void>
  run?: Run
  /** The Model Providers its Agent can use, as of when it last took them up. */
  usable: string[]
}

export type {
  Answered,
  Ask,
  ModelRequest,
  Pause,
  Received,
  ReplyPart,
} from "./fake-script.ts"

export type FakeRuntimeOptions = FakeAccountsOptions & {
  /** The reply to a Prompt nothing was scripted for. */
  reply?: (prompt: string) => ReplyPart[]
  /** Milliseconds between the words of a Message, so it visibly streams. */
  wordDelay?: number
}

const DEFAULT_REPLY = () => ["Done."]

export class FakeRuntime implements AgentRuntime {
  readonly capabilities: Capabilities = { steer: true }
  /** Everything every Session's Agent has read, in order. */
  readonly received: Received[] = []
  /** Every model request every Session's Agent made, in order. */
  readonly requests: ModelRequest[] = []
  /** Every Question's answer, in the order they were given. */
  readonly answers: Answered[] = []
  /** Every Session it resumed, as `resume` was asked. */
  readonly resumed: { sessionId: string; directory: string }[] = []
  /** Whether it can resume a Session it doesn't have open. */
  resumes = true
  /** Unique to this instance, so a restarted Host's new Sessions are new. */
  private readonly instance = Math.random().toString(36).slice(2, 8)
  private readonly catalog = new FakeModels()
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

  /** `providerId` offers `models` once it is signed in to. */
  offers(providerId: string, models: FakeModel[]) {
    this.catalog.offers(providerId, models)
  }

  /** The Agent says what a Session has used. */
  reportUsage(sessionId: string, usage: { context?: number; cost?: number }) {
    this.emit(this.find(sessionId), { type: "usage", usage })
  }

  /** The Agent's reply to the next Prompt. Scripts queue, in order. */
  willReply(parts: ReplyPart[], { pause = "none" }: { pause?: Pause } = {}) {
    this.scripts.push({ parts, pause })
  }

  /**
   * The Agent goes on from where it is waiting, in every Session; with
   * `then` as the rest of its reply, if given.
   */
  letReply(then?: ReplyPart[]) {
    for (const session of this.sessions.values()) {
      const run = session.run
      if (run?.release) {
        const release = run.release
        run.release = undefined
        if (then) run.rest = [...then]
        release()
      }
    }
  }

  /** Whether an Agent is waiting to be let reply. */
  get waiting() {
    return [...this.sessions.values()].some((s) => s.run?.release)
  }

  async open(directory: string, wanted?: ModelChoice) {
    return this.keep(`fake-${this.instance}-${++this.ids}`, directory, wanted)
  }

  async resume(sessionId: string, directory: string, wanted?: ModelChoice) {
    const open = this.sessions.get(sessionId)
    if (open)
      return { id: open.id, directory: open.directory, model: open.model }
    if (!this.resumes) throw new Error("This Agent Runtime can't resume it")
    this.resumed.push({ sessionId, directory })
    return this.keep(sessionId, directory, wanted)
  }

  private keep(id: string, directory: string, wanted?: ModelChoice) {
    const model = this.catalog.resolve(this.accounts.signedIn, wanted)
    this.sessions.set(id, {
      id,
      directory,
      model,
      listeners: new Set(),
      usable: this.accounts.signedIn,
    })
    return { id, directory, model }
  }

  async choose(sessionId: string, wanted: ModelChoice) {
    const session = this.find(sessionId)
    session.model = this.catalog.resolve(this.accounts.signedIn, wanted)!
    return session.model
  }

  async models() {
    return this.catalog.available(this.accounts.signedIn)
  }

  async prompt(sessionId: string, text: string) {
    const session = this.find(sessionId)
    if (session.run)
      throw new Error("The Agent is working: steering is not supported")
    const script = this.scripts.shift() ?? {
      parts: this.options.reply(text),
      pause: "none" as const,
    }
    session.run = { stopped: false, rest: [...script.parts], steers: [] }
    this.received.push({ sessionId, text, as: "prompt" })
    this.emit(session, { type: "run_started" })
    void this.work(session, script.pause)
  }

  async steer(sessionId: string, text: string) {
    const session = this.find(sessionId)
    if (!session.run) throw new Error("No Run is going to steer")
    session.run.steers.push(text)
  }

  async takeBackSteers(sessionId: string) {
    return this.find(sessionId).run?.steers.splice(0) ?? []
  }

  async stop(sessionId: string) {
    const session = this.find(sessionId)
    if (!session.run) return
    session.run.stopped = true
    session.run.steers.length = 0
    session.run.release?.()
    session.run.asking?.answer(undefined)
    this.settle(session)
  }

  async forget(sessionId: string) {
    const session = this.sessions.get(sessionId)
    this.sessions.delete(sessionId)
    session?.listeners.clear()
    const run = session?.run
    if (!run) return
    run.stopped = true
    run.release?.()
    run.asking?.answer(undefined)
  }

  async answer(sessionId: string, questionId: string, answer?: string) {
    const asking = this.find(sessionId).run?.asking
    if (asking?.id === questionId) asking.answer(answer)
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

  private async work(session: Kept, pause: Pause) {
    const run = session.run!
    let messages = 0
    let tools = 0
    for (let first = true; ; first = false) {
      const waits = first ? pause === "before" : pause === "between"
      if (waits && (first || run.rest.length > 0))
        await new Promise<void>((release) => (run.release = release))
      if (run.stopped) return
      this.readSteers(session, run)
      this.requests.push({ sessionId: session.id, model: session.model })
      const part = run.rest.shift()
      if (part === undefined) break
      if (typeof part === "string")
        await this.write(session, `m${++messages}`, part)
      else if ("ask" in part) await this.ask(session, run, part)
      else await this.useTool(session, `t${++tools}`, part)
      if (run.stopped) return
    }
    this.settle(session)
  }

  /** The Agent reads every steer waiting, at its next step. */
  private readSteers(session: Kept, run: Run) {
    for (const text of run.steers.splice(0)) {
      this.received.push({ sessionId: session.id, text, as: "steer" })
      this.emit(session, { type: "steered", text })
    }
  }

  private async write(session: Kept, id: string, text: string) {
    const messageId = `${session.id}-${this.instance}-${id}-${++this.ids}`
    for (const word of text.match(/\S+\s*/g) ?? [text]) {
      await sleep(this.options.wordDelay)
      if (session.run?.stopped) return
      this.emit(session, { type: "message_text", messageId, text: word })
    }
  }

  private async useTool(
    session: Kept,
    toolCallId: string,
    part: Extract<ReplyPart, { tool: string }>
  ) {
    const id = `${session.id}-${this.instance}-${toolCallId}-${++this.ids}`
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

  /** Ask, and wait for an answer or the time limit; then go on. */
  private async ask(
    session: Kept,
    run: Run,
    { ask, then }: Extract<ReplyPart, { ask: Ask }>
  ) {
    const id = `${session.id}-${this.instance}-q${++this.ids}`
    const answer = await new Promise<string | undefined>((answered) => {
      const timer =
        ask.timeLimit && setTimeout(() => answered(undefined), ask.timeLimit)
      run.asking = {
        id,
        answer: (answer) => {
          if (timer) clearTimeout(timer)
          answered(answer)
        },
      }
      this.emit(session, { type: "question_asked", question: { ...ask, id } })
    })
    run.asking = undefined
    this.answers.push({ sessionId: session.id, title: ask.title, answer })
    if (then && !run.stopped) run.rest.unshift(...then(answer))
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
