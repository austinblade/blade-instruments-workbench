import type {
  AgentEvent,
  AgentRuntime,
  Capabilities,
  ModelChoice,
  PromptAttachment,
  RuntimeAgent,
  RuntimeKeep,
  RuntimeOpening,
  RuntimeSession,
  RuntimeSessionTools,
  RuntimeSkill,
  Unsubscribe,
} from "@workbench/agent-runtime"
import type { ProcessExit } from "@workbench/sandbox"

import { type Branch } from "./branch.ts"
import { reserves } from "./compaction.ts"
import {
  cacheOf,
  compactAt,
  compactNow,
  settled as budgetSettled,
  type Budgeted,
  type BudgetNeeds,
} from "./context-budget.ts"
import { piPaths } from "./launch.ts"
import { REFRESH_COMMAND, REFRESHED_ENTRY } from "./model-refresh.ts"
import { scheduleRefresh, waitRefresh } from "./refresh.ts"
import type { PiRecord, RpcConnection } from "./rpc.ts"
import { providersOf, reportUsage, runOn, runsOn } from "./session-model.ts"
import { echoes, piPrompt } from "./prompt-message.ts"
import { startChild, type ChildOptions } from "./start-child.ts"
import { Dialogs } from "./questions.ts"
import { removeSessionFiles } from "./session-files.ts"
import { ASIDE_COMMANDS, askBeside, heardAside, type Asides } from "./asides.ts"
import { handleKeepRequest } from "./keep-wire.ts"
import { TITLING } from "./session-title.ts"
import { SUGGESTING } from "./suggested-prompt.ts"
import { giveUpCalls, handleToolRequest } from "./tool-wire.ts"
import { Translation } from "./translate.ts"

export type PiAccounts = Pick<
  AgentRuntime,
  "providers" | "signIn" | "signOut" | "usableBy" | "models"
>

export type PiRuntimeOptions = ChildOptions & {
  /** Account operations supplied by composition; Sessions never handle Credentials. */
  accounts: PiAccounts
}

type Skills = readonly RuntimeSkill[]

type Kept = RuntimeSession &
  Asides &
  Budgeted & {
    connection: RpcConnection
    /** The Skills its Agent is offered: pi's child has each by `--skill`. */
    skills: Skills
    tools?: RuntimeSessionTools
    calls: Set<AbortController>
    /** The Named Agent it is: pi's child has its flags (launch.ts). */
    agent?: RuntimeAgent
    translation: Translation
    dialogs: Dialogs
    listeners: Set<(event: AgentEvent) => void>
    ended: boolean
    prompting: number
    refreshPending: boolean
    refreshing?: Promise<void>
    refreshAcknowledged: boolean
    /** What its last model request read from and wrote to the cache. */
    cache?: { read: number; write: number }
  }

/** The adapter's own commands, which no Prompt may run. */
const RESERVED = new Set(
  [REFRESH_COMMAND, ...ASIDE_COMMANDS].map((command) => `/${command}`)
)

/** One private RPC child per Session (adr/0004); see start-child.ts. */
export class PiRuntime implements AgentRuntime {
  readonly capabilities: Capabilities = { steer: true }
  private readonly sessions = new Map<string, Kept>()
  private readonly opening = new Set<RpcConnection>()
  private readonly log: (line: string) => void

  private readonly options: PiRuntimeOptions
  private modelRevision = 0
  private closed = false

  constructor(options: PiRuntimeOptions) {
    this.options = options
    this.log = options.log ?? (() => {})
  }

  open(directory: string, opening: RuntimeOpening = {}) {
    return this.start(directory, opening)
  }

  async resume(
    sessionId: string,
    directory: string,
    opening: RuntimeOpening = {}
  ) {
    const open = this.sessions.get(sessionId)
    if (open && !open.ended)
      return {
        id: sessionId,
        directory: open.directory,
        model: await runsOn(open.connection),
      }
    // A child that ended starts again as the Named Agent it was.
    const agent = opening.agent ?? open?.agent
    return this.start(directory, { ...opening, agent }, { sessionId })
  }

  fork(
    sessionId: string,
    directory: string,
    promptIndex: number,
    opening: RuntimeOpening = {}
  ) {
    const branch = { kind: "fork", promptIndex } as const
    return this.start(directory, opening, { sessionId, branch })
  }

  clone(sessionId: string, directory: string, opening: RuntimeOpening = {}) {
    const branch = { kind: "clone" } as const
    return this.start(directory, opening, { sessionId, branch })
  }

  private async start(
    directory: string,
    { model, skills = [], tools, agent }: RuntimeOpening,
    { sessionId, branch }: { sessionId?: string; branch?: Branch } = {}
  ) {
    if (this.closed) throw new Error("The Agent Runtime is closed")
    const revision = this.modelRevision
    // The reserves the child reads as it starts (context-budget.ts).
    const loaded = reserves(this.budgetNeeds.agentDir)
    let kept: Kept | undefined
    const { connection, id } = await startChild(
      this.options,
      directory,
      {
        hear: (record) => kept && this.hear(kept, record),
        accepted: (response) => {
          if (
            kept &&
            response.command === "prompt" &&
            response.data.disposition === "started"
          )
            this.emit(kept, kept.translation.started())
        },
      },
      { sessionId, skills, opening: this.opening, branch, tools, agent }
    )
    if (this.closed) {
      await connection.stop(1_000)
      throw new Error("The Agent Runtime is closed")
    }
    const session: Kept = (kept = {
      id,
      directory,
      connection,
      skills,
      tools,
      calls: new Set(),
      agent,
      translation: new Translation(id, this.log),
      dialogs: new Dialogs(),
      listeners: this.sessions.get(id)?.listeners ?? new Set(),
      ended: false,
      prompting: 0,
      refreshPending: revision !== this.modelRevision,
      refreshAcknowledged: false,
      reserves: loaded,
    })
    this.sessions.set(id, session)
    void connection.exited.then((exit) => this.ended(session, exit))
    await this.logRefreshFailure(session, this.tryRefresh(session))
    return {
      id,
      directory,
      model: model ? await runOn(connection, model) : await runsOn(connection),
    }
  }

  async choose(sessionId: string, model: ModelChoice) {
    const session = this.live(sessionId)
    await this.logRefreshFailure(session, session.refreshing)
    return runOn(session.connection, model)
  }

  models() {
    return this.options.accounts.models()
  }

  compactAt = (sessionId: string, tokens: number | null) =>
    compactAt(this.live(sessionId), tokens, this.budgetNeeds)
  compact = (sessionId: string, instructions?: string) =>
    compactNow(this.live(sessionId), this.log, instructions)
  /** What the Host keeps as a Session compacts (keep-wire.ts). */
  private keep?: RuntimeKeep
  keepWith = (keep: RuntimeKeep) => void (this.keep = keep)

  private get budgetNeeds(): BudgetNeeds {
    return {
      agentDir: piPaths(this.options.stateDir).agentDir,
      models: () => this.models(),
      log: this.log,
    }
  }

  async prompt(
    sessionId: string,
    text: string,
    attachments?: readonly PromptAttachment[]
  ) {
    if (RESERVED.has(text.split(" ", 1)[0]!))
      throw new Error("That command is reserved by the Agent Runtime")
    const session = this.live(sessionId)
    const sent = piPrompt(text, attachments, session.skills)
    // A prompt in preflight may be about to start even before run_started.
    const steer = session.translation.working || session.prompting > 0
    if (steer) session.translation.steering(text, echoes(sent.message))
    session.prompting++
    try {
      if (session.refreshing)
        await this.logRefreshFailure(session, session.refreshing)
      await session.connection.send({
        type: "prompt",
        ...sent,
        ...(steer ? { streamingBehavior: "steer" as const } : {}),
      })
    } finally {
      session.prompting--
      void this.logRefreshFailure(session, this.tryRefresh(session))
    }
  }

  async steer(
    sessionId: string,
    text: string,
    attachments?: readonly PromptAttachment[]
  ) {
    const session = this.live(sessionId)
    if (!session.translation.working && session.prompting === 0)
      throw new Error("No Run is going to steer")
    await this.prompt(sessionId, text, attachments)
  }

  async takeBackSteers(sessionId: string) {
    const session = this.live(sessionId)
    const response = await session.connection.send({ type: "clear_queue" })
    if (response.command !== "clear_queue") throw new Error("pi answered oddly")
    const { steering, followUp } = response.data
    // The adapter never queues a follow-up: a queued Prompt waits on the Host.
    if (followUp.length)
      this.log(`Session ${sessionId}: dropped ${followUp.length} follow-ups`)
    return session.translation.tookBack(steering)
  }

  async stop(sessionId: string) {
    const session = this.live(sessionId)
    if (!session.translation.working) return
    giveUpCalls(session)
    // pi's abort goes on to whatever is still queued (rpc-commands.md).
    await this.takeBackSteers(sessionId)
    await session.connection.send({ type: "abort" })
  }

  async forget(sessionId: string) {
    const session = this.sessions.get(sessionId)
    this.sessions.delete(sessionId)
    session?.listeners.clear()
    if (session) giveUpCalls(session)
    await session?.connection.stop(1_000)
    removeSessionFiles(this.options.stateDir, sessionId)
  }

  async answer(sessionId: string, questionId: string, answer?: string) {
    const session = this.live(sessionId)
    const response = session.dialogs.answer(questionId, answer)
    if (response) session.connection.answer(response)
  }

  async suggest(sessionId: string) {
    return askBeside(this.live(sessionId), SUGGESTING)
  }

  async title(sessionId: string) {
    return askBeside(this.live(sessionId), TITLING)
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

  providers = () => this.options.accounts.providers()
  signIn: AgentRuntime["signIn"] = (...asked) =>
    this.options.accounts.signIn(...asked)
  signOut = (id: string) => this.options.accounts.signOut(id)
  usableBy = (id: string) => this.options.accounts.usableBy(id)

  /** The live child's model snapshot, for composition to supply via usableBy. */
  availableProviders(sessionId: string): Promise<string[]> {
    return providersOf(this.live(sessionId).connection)
  }

  /** Call after a Credential changes. Busy children refresh when their Run settles. */
  async refreshModels(): Promise<void> {
    this.modelRevision++
    const sessions = [...this.sessions.values()].filter(
      (session) => !session.ended
    )
    for (const session of sessions) session.refreshPending = true
    await Promise.all(sessions.map((session) => this.tryRefresh(session)))
  }

  async close(): Promise<ProcessExit[]> {
    this.closed = true
    const connections = [
      ...this.opening,
      ...[...this.sessions.values()].map((s) => s.connection),
    ]
    return Promise.all(connections.map((c) => c.stop()))
  }

  get pids() {
    return [...this.sessions.values()]
      .filter((s) => !s.ended)
      .flatMap((s) => (s.connection.pid ? [s.connection.pid] : []))
  }

  private hear(session: Kept, record: PiRecord) {
    if (heardAside(session, record)) return
    if (record.type === "extension_ui_request") {
      const { keep, log } = this
      const emit = (event: AgentEvent) => this.emit(session, [event])
      if (handleToolRequest(record, session, log)) return
      if (handleKeepRequest(record, session, { keep, emit, log })) return
      const question = session.dialogs.asked(record)
      if (question) this.emit(session, [{ type: "question_asked", question }])
      return
    }
    if (record.type === "extension_error")
      return this.log(`pi extension failed: ${record.error}`)
    if (
      record.type === "entry_appended" &&
      record.entry.type === "custom" &&
      record.entry.customType === REFRESHED_ENTRY
    ) {
      session.refreshAcknowledged = true
      return
    }
    const events = session.translation.read(record)
    if (record.type === "turn_end") session.cache = cacheOf(record.message)
    if (record.type === "agent_settled") {
      void this.logRefreshFailure(session, this.tryRefresh(session))
      void budgetSettled(session, this.budgetNeeds).catch((error) =>
        this.log(`Session ${session.id}: ${String(error)}`)
      )
    }
    this.emit(session, events)
    if (record.type === "turn_end" || record.type === "agent_settled")
      void reportUsage(
        session,
        (event) => this.emit(session, [event]),
        this.log
      )
  }

  private tryRefresh(session: Kept) {
    return scheduleRefresh(session, () => this.closed)
  }

  private logRefreshFailure(session: Kept, refresh?: Promise<void>) {
    return waitRefresh(session, refresh, this.log)
  }

  private ended(session: Kept, exit: ProcessExit) {
    session.ended = true
    giveUpCalls(session)
    if (exit.code !== 0)
      this.log(
        `Session ${session.id}: pi exited (${exit.signal ?? exit.code}): ${session.connection.diagnostics}`
      )
    this.emit(session, session.translation.settled())
  }

  private emit(session: Kept, events: AgentEvent[]) {
    for (const event of events)
      for (const listener of session.listeners) listener(event)
  }

  private find(sessionId: string) {
    const session = this.sessions.get(sessionId)
    if (!session) throw new Error(`No Session ${sessionId}`)
    return session
  }

  private live(sessionId: string) {
    const session = this.find(sessionId)
    if (session.ended)
      throw new Error(`Session ${sessionId}'s Agent has stopped`)
    return session
  }
}
