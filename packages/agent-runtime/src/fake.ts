import { FakeAccounts } from "./fake-accounts.ts"
import { FakeCompaction } from "./fake-compaction.ts"
import { FakeGuesses } from "./fake-guesses.ts"
import { FakeModels, type FakeModel } from "./fake-models.ts"
import { replying, type FakeRuntimeOptions } from "./fake-options.ts"
import { FakeTools } from "./fake-offered-tools.ts"
import { FakeScripts } from "./fake-scripts.ts"
import { allows, workRun } from "./fake-run.ts"
import type { Page } from "./fake-write.ts"
import type {
  Answered,
  ModelRequest,
  Pause,
  Received,
  ReplyPart,
  Run,
} from "./fake-script.ts"
import type {
  AgentEvent,
  AgentRuntime,
  Capabilities,
  ModelChoice,
  PromptAttachment,
  RuntimeAgent,
  RuntimeOpening,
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
 * Its Agent compacts as fake-compaction.ts says, recording each in
 * `compaction`.
 *
 * It resumes any Session by id unless `resumes` is false. `offered` records
 * Skills, `offeredTools` the Extension tools each Session received, and
 * `agents` the Named Agent each is: a scripted Tool Call of a Tool Kind
 * its Agent may not use ends as an error, without its change.
 * Its Accounts (fake-accounts.ts) change once no Run is going.
 */

type AgentUsage = Extract<AgentEvent, { type: "usage" }>["usage"]
type Step = (step: SignInStep) => void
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

export type { FakeRuntimeOptions }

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
  /** Every Session it forked, as `fork` was asked. */
  readonly forked: { from: string; to: string; promptIndex: number }[] = []
  /** Every Session it cloned, as `clone` was asked. */
  readonly cloned: { from: string; to: string }[] = []
  /** The Skills each Session's Agent was offered, by the Session's id. */
  readonly offered = new Map<string, readonly RuntimeSkill[]>()
  /** The Named Agent each Session's Agent is, if it was opened as one. */
  readonly agents = new Map<string, RuntimeAgent>()
  private readonly tools = new FakeTools()
  readonly offeredTools = this.tools.offered
  readonly invokeTool = this.tools.invoke
  private readonly guesses = new FakeGuesses()
  /** Its guesses at the next Prompt (fake-guesses.ts): scripted, and asked. */
  readonly guessed = this.guesses.guessed
  readonly willGuess = this.guesses.will
  readonly letGuess = this.guesses.let
  /** Its Titles for Sessions, scripted and asked for as its guesses are. */
  readonly titles = new FakeGuesses()
  /** Whether it can resume a Session it doesn't have open. */
  resumes = true
  /** Unique to this instance, so a restarted Host's new Sessions are new. */
  private readonly instance = Math.random().toString(36).slice(2, 8)
  private readonly catalog = new FakeModels()
  private readonly sessions = new Map<string, Kept>()
  private readonly scripts = new FakeScripts()
  private readonly options: ReturnType<typeof replying>
  private readonly accounts: FakeAccounts
  private ids = 0
  readonly compaction = new FakeCompaction({
    emit: (id, event) => this.emit(this.find(id), event),
    window: (id) => this.catalog.window(this.sessions.get(id)?.model),
    received: this.received,
    run: (id) => this.sessions.get(id)?.run,
    delay: () => this.options.compactionDelay,
  })
  constructor(options: FakeRuntimeOptions = {}) {
    this.options = replying(options)
    // A waiting Agent takes up the Accounts as they change; a working one
    // when it settles (`settle`).
    this.accounts = new FakeAccounts(options, () => {
      for (const session of this.sessions.values())
        if (!session.run) session.usable = this.accounts.signedIn
    })
  }

  /** Every browser or device code Sign-in waiting on the person finishes. */
  finishOnProvidersSite = () => this.accounts.finishOnProvidersSite()

  /** `providerId` offers `models` once it is signed in to. */
  offers(providerId: string, models: FakeModel[]) {
    this.catalog.offers(providerId, models)
  }

  /** The Agent says what a Session has used: its Usage (host-api). */
  reportUsage = (sessionId: string, usage: AgentUsage) =>
    this.emit(this.find(sessionId), { type: "usage", usage })

  /** The Agent's reply to the next Prompt. Scripts queue, in order. */
  willReply(parts: ReplyPart[], { pause = "none" }: { pause?: Pause } = {}) {
    this.scripts.add(parts, pause)
  }

  /** The reply of a Session that is the Named Agent `agent`, first. */
  willReplyAs(
    agent: string,
    parts: ReplyPart[],
    { pause = "none" }: { pause?: Pause } = {}
  ) {
    this.scripts.add(parts, pause, agent)
  }

  /**
   * The Agent goes on from where it is waiting, in every Session, or only
   * in `sessionId`'s; with `then` as the rest of its reply, if given.
   */
  letReply(then?: ReplyPart[], sessionId?: string) {
    for (const { id, run } of this.sessions.values()) {
      const release = run?.release
      if ((sessionId && id !== sessionId) || !release) continue
      run.release = undefined
      if (then) run.rest = [...then]
      release()
    }
  }

  /** The tool an Agent holds in, in any Session, prints `line`. */
  print = (line: string) =>
    [...this.sessions.values()].forEach((s) => s.run?.print?.(line))

  /** Whether an Agent is waiting to be let reply. */
  get waiting() {
    return [...this.sessions.values()].some((s) => s.run?.release)
  }

  async open(directory: string, opening: RuntimeOpening = {}) {
    const id = `fake-${this.instance}-${++this.ids}`
    return this.keep(id, directory, opening)
  }

  async resume(
    sessionId: string,
    directory: string,
    opening: RuntimeOpening = {}
  ) {
    const open = this.sessions.get(sessionId)
    if (open)
      return { id: open.id, directory: open.directory, model: open.model }
    if (!this.resumes) throw new Error("This Agent Runtime can't resume it")
    this.resumed.push({ sessionId, directory })
    return this.keep(sessionId, directory, opening)
  }

  async fork(
    sessionId: string,
    directory: string,
    promptIndex: number,
    opening?: RuntimeOpening
  ) {
    const opened = await this.open(directory, opening)
    this.forked.push({ from: sessionId, to: opened.id, promptIndex })
    return opened
  }

  async clone(sessionId: string, directory: string, opening?: RuntimeOpening) {
    const opened = await this.open(directory, opening)
    this.cloned.push({ from: sessionId, to: opened.id })
    return opened
  }

  private keep(
    id: string,
    directory: string,
    { model: wanted, skills = [], tools, agent }: RuntimeOpening
  ) {
    const model = this.catalog.resolve(this.accounts.signedIn, wanted)
    this.offered.set(id, skills)
    this.tools.keep(id, tools)
    if (agent) this.agents.set(id, agent)
    else this.agents.delete(id)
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

  compactAt = async (sessionId: string, tokens: number | null) =>
    this.compaction.at(this.find(sessionId).id, tokens)
  compact = async (sessionId: string, instructions?: string) =>
    this.compaction.now(this.find(sessionId).id, instructions)
  keepWith: AgentRuntime["keepWith"] = (keep) => this.compaction.keepWith(keep)

  async prompt(
    sessionId: string,
    text: string,
    attachments: readonly PromptAttachment[] = []
  ) {
    const session = this.find(sessionId)
    if (session.run)
      throw new Error("The Agent is working: steering is not supported")
    const script = this.scripts.next(this.agents.get(sessionId)?.name) ?? {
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
    this.tools.stop(sessionId)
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
    this.agents.delete(sessionId)
    this.tools.forget(sessionId)
    this.compaction.forget(sessionId)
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

  async suggest(sessionId: string) {
    this.find(sessionId)
    return this.guesses.guess(sessionId)
  }

  async title(sessionId: string) {
    this.find(sessionId)
    return this.titles.guess(sessionId)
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

  // ---- Accounts (fake-accounts.ts) -----------------------------------------
  readonly providers = async () => this.accounts.providers()
  readonly signIn = (id: string, ask: SignInRequest, step: Step) =>
    this.accounts.signIn(id, ask, step)
  readonly signOut = async (id: string) => this.accounts.signOut(id)

  async usableBy(sessionId: string) {
    return [...this.find(sessionId).usable]
  }

  // ---- The Agent at work -------------------------------------------------

  private work(session: Kept, pause: Pause) {
    return workRun(
      {
        run: session.run!,
        page: this.page(session),
        allows: (kind) => allows(this.agents.get(session.id), kind),
        nextId: (of) => `${session.id}-${this.instance}-${of}-${++this.ids}`,
        onStep: () =>
          this.requests.push({ sessionId: session.id, model: session.model }),
        afterTurn: () => this.compaction.afterTurn(session.id),
        onContext: (part) => this.compaction.turn(session.id, part),
        onTooLong: () => this.compaction.tooLong(session.id),
        onSteer: (text, attachments) => {
          this.read(session.id, text, attachments, "steer")
          this.emit(session, { type: "steered", text })
        },
        onAnswered: (title, answer) =>
          this.answers.push({ sessionId: session.id, title, answer }),
        onSettled: () => this.settle(session),
      },
      pause
    )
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
