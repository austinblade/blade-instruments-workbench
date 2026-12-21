import { FakeAccounts, type FakeAccountsOptions } from "./fake-accounts.ts"
import { askAndWait } from "./fake-ask.ts"
import { FakeModels, type FakeModel } from "./fake-models.ts"
import { useTool } from "./fake-tools.ts"
import { think, write, type Page } from "./fake-write.ts"
import type {
  Answered,
  Ask,
  ModelRequest,
  Pause,
  Received,
  ReplyPart,
  Run,
  Script,
} from "./fake-script.ts"
import type {
  AgentEvent,
  AgentRuntime,
  Capabilities,
  ModelChoice,
  PromptAttachment,
  RuntimeSession,
  RuntimeSkill,
  SignInRequest,
  SignInStep,
  Unsubscribe,
} from "./port.ts"
import { skillNamed } from "./skills.ts"

/*
 * The Fake Runtime: an Adapter scripted in the workbench's words, for tests
 * and for a Host with no real runtime yet. It passes the Contract Suite like
 * any other Adapter. Its Agent replies as a test scripts it
 * (fake-script.ts); `received` is everything it read, and `answers` what
 * every Question was answered with.
 *
 * Each step of a Run is a model request, on whatever the Session runs on
 * at that moment: `requests` lists them. `offers` scripts a provider's
 * Models (fake-models.ts), and `reportUsage` what a Session has used.
 *
 * It remembers nothing between instances, as a Host restart makes a new
 * one, but it resumes any Session by its id: `resumed` lists them. Set
 * `resumes` false for one that can't. `offered` is the Skills each Session
 * was opened or resumed with; a Prompt or steer that names one records it.
 *
 * Its Accounts are fake-accounts.ts's. Each Session's Agent can use what
 * was signed in to when it last took up the Accounts: at once when it is
 * waiting, and when its Run settles if it is working, as a real Agent that
 * has to restart to see a new Credential does.
 */

type Skills = readonly RuntimeSkill[]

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
  Tool,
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
  /** The Skills each Session's Agent was offered, by the Session's id. */
  readonly offered = new Map<string, readonly RuntimeSkill[]>()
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

  /** The tool an Agent holds in, in any Session, prints `line`. */
  print(line: string) {
    for (const session of this.sessions.values()) session.run?.print?.(line)
  }

  /** Whether an Agent is waiting to be let reply. */
  get waiting() {
    return [...this.sessions.values()].some((s) => s.run?.release)
  }

  async open(directory: string, wanted?: ModelChoice, skills: Skills = []) {
    const id = `fake-${this.instance}-${++this.ids}`
    return this.keep(id, directory, wanted, skills)
  }

  async resume(
    sessionId: string,
    directory: string,
    wanted?: ModelChoice,
    skills: Skills = []
  ) {
    const open = this.sessions.get(sessionId)
    if (open)
      return { id: open.id, directory: open.directory, model: open.model }
    if (!this.resumes) throw new Error("This Agent Runtime can't resume it")
    this.resumed.push({ sessionId, directory })
    return this.keep(sessionId, directory, wanted, skills)
  }

  private keep(
    id: string,
    directory: string,
    wanted: ModelChoice | undefined,
    skills: Skills
  ) {
    const model = this.catalog.resolve(this.accounts.signedIn, wanted)
    this.offered.set(id, skills)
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

  async prompt(
    sessionId: string,
    text: string,
    attachments: readonly PromptAttachment[] = []
  ) {
    const session = this.find(sessionId)
    if (session.run)
      throw new Error("The Agent is working: steering is not supported")
    const script = this.scripts.shift() ?? {
      parts: this.options.reply(text),
      pause: "none" as const,
    }
    session.run = { stopped: false, rest: [...script.parts], steers: [] }
    this.read(sessionId, text, attachments, "prompt")
    this.emit(session, { type: "run_started" })
    void this.work(session, script.pause)
  }

  async steer(
    sessionId: string,
    text: string,
    attachments: readonly PromptAttachment[] = []
  ) {
    const session = this.find(sessionId)
    if (!session.run) throw new Error("No Run is going to steer")
    session.run.steers.push({ text, attachments })
  }

  async takeBackSteers(sessionId: string) {
    const steers = this.find(sessionId).run?.steers.splice(0) ?? []
    return steers.map((steer) => steer.text)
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
    const page = this.page(session)
    const id = (of: string) =>
      `${session.id}-${this.instance}-${of}-${++this.ids}`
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
        await write(page, id(`m${++messages}`), part)
      else if ("think" in part) await think(page, id("k"), part.think)
      else if ("ask" in part) await this.ask(session, run, part)
      else await useTool(run, id(`t${++tools}`), part, page.emit, page.delay)
      if (run.stopped) return
    }
    this.settle(session)
  }

  /** The Agent reads every steer waiting, at its next step. */
  private readSteers(session: Kept, run: Run) {
    for (const { text, attachments } of run.steers.splice(0)) {
      this.read(session.id, text, attachments, "steer")
      this.emit(session, { type: "steered", text })
    }
  }

  /** What the Agent read, and the Skill it names, if it names one. */
  private read(
    sessionId: string,
    text: string,
    attachments: readonly PromptAttachment[],
    as: Received["as"]
  ) {
    const named = skillNamed(text, this.offered.get(sessionId) ?? [])
    const skill = named ? { skill: named.skill } : {}
    this.received.push({ sessionId, text, attachments, as, ...skill })
  }

  /** Where the Agent writes in `session` (fake-write.ts). */
  private page(session: Kept): Page {
    const emit = (event: AgentEvent) => this.emit(session, event)
    return { run: () => session.run, emit, delay: this.options.wordDelay }
  }

  /** Ask, and wait for an answer or the time limit; then go on. */
  private async ask(
    session: Kept,
    run: Run,
    { ask, then }: Extract<ReplyPart, { ask: Ask }>
  ) {
    const id = `${session.id}-${this.instance}-q${++this.ids}`
    const answer = await askAndWait(run, id, ask, (event) =>
      this.emit(session, event)
    )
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
