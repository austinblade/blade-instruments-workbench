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
} from "@workbench/agent-runtime"
import type { ProcessExit } from "@workbench/sandbox"

import { REFRESH_COMMAND, REFRESHED_ENTRY } from "./model-refresh.ts"
import { requestRefresh } from "./refresh.ts"
import type { PiRecord, RpcConnection } from "./rpc.ts"
import { providersOf, runOn, runsOn, usageOf } from "./session-model.ts"
import { echoes, piPrompt } from "./prompt-message.ts"
import { startChild, type ChildOptions } from "./start-child.ts"
import { Dialogs } from "./questions.ts"
import { removeSessionFiles } from "./session-files.ts"
import { Translation } from "./translate.ts"

/*
 * pi behind the Agent Runtime port (adr/0003, adr/0004): one `pi --mode rpc`
 * child per open Session, started through the Process Runner (adr/0008)
 * and stopped by closing its stdin. A Session's id is the id pi gives it,
 * and resuming one starts a child on that id (start-child.ts).
 */

export type PiAccounts = Pick<
  AgentRuntime,
  "providers" | "signIn" | "signOut" | "usableBy" | "models"
>

export type PiRuntimeOptions = ChildOptions & {
  /** Account operations supplied by composition; Sessions never handle Credentials. */
  accounts: PiAccounts
}

type Skills = readonly RuntimeSkill[]

type Kept = RuntimeSession & {
  connection: RpcConnection
  /** The Skills its Agent is offered: pi's child has each by `--skill`. */
  skills: Skills
  translation: Translation
  dialogs: Dialogs
  listeners: Set<(event: AgentEvent) => void>
  ended: boolean
  prompting: number
  refreshPending: boolean
  refreshing?: Promise<void>
  refreshAcknowledged: boolean
}

export class PiRuntime implements AgentRuntime {
  /** pi reads a steer after its current turn's tool calls. */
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

  open(directory: string, model?: ModelChoice, skills: Skills = []) {
    return this.start(directory, model, { skills })
  }

  async resume(
    sessionId: string,
    directory: string,
    model?: ModelChoice,
    skills: Skills = []
  ) {
    const open = this.sessions.get(sessionId)
    if (open && !open.ended)
      return {
        id: sessionId,
        directory: open.directory,
        model: await runsOn(open.connection),
      }
    return this.start(directory, model, { sessionId, skills })
  }

  /** A pi child for a Session: a new one, or `sessionId` resumed. */
  private async start(
    directory: string,
    model: ModelChoice | undefined,
    { sessionId, skills }: { sessionId?: string; skills: Skills }
  ) {
    if (this.closed) throw new Error("The Agent Runtime is closed")
    const revision = this.modelRevision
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
      { sessionId, skills, opening: this.opening }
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
      translation: new Translation(id, this.log),
      dialogs: new Dialogs(),
      listeners: this.sessions.get(id)?.listeners ?? new Set(),
      ended: false,
      prompting: 0,
      refreshPending: revision !== this.modelRevision,
      refreshAcknowledged: false,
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

  async prompt(
    sessionId: string,
    text: string,
    attachments?: readonly PromptAttachment[]
  ) {
    if (text.split(" ", 1)[0] === `/${REFRESH_COMMAND}`)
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
    // pi's abort goes on to whatever is still queued (rpc-commands.md).
    await this.takeBackSteers(sessionId)
    await session.connection.send({ type: "abort" })
  }

  /** Its child stops, unheard, and pi's file of it goes. */
  async forget(sessionId: string) {
    const session = this.sessions.get(sessionId)
    this.sessions.delete(sessionId)
    session?.listeners.clear()
    await session?.connection.stop(1_000)
    removeSessionFiles(this.options.stateDir, sessionId)
  }

  async answer(sessionId: string, questionId: string, answer?: string) {
    const session = this.live(sessionId)
    const response = session.dialogs.answer(questionId, answer)
    if (response) session.connection.answer(response)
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

  providers() {
    return this.options.accounts.providers()
  }

  signIn(
    providerId: string,
    request: SignInRequest,
    step: (step: SignInStep) => void
  ) {
    return this.options.accounts.signIn(providerId, request, step)
  }

  signOut(providerId: string) {
    return this.options.accounts.signOut(providerId)
  }

  usableBy(sessionId: string) {
    return this.options.accounts.usableBy(sessionId)
  }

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

  /** Stop every pi child by closing its stdin, and wait for each to exit. */
  async close(): Promise<ProcessExit[]> {
    this.closed = true
    const connections = [
      ...this.opening,
      ...[...this.sessions.values()].map((s) => s.connection),
    ]
    return Promise.all(connections.map((c) => c.stop()))
  }

  /** The pids of the pi children running now. */
  get pids() {
    return [...this.sessions.values()]
      .filter((s) => !s.ended)
      .flatMap((s) => (s.connection.pid ? [s.connection.pid] : []))
  }

  private hear(session: Kept, record: PiRecord) {
    if (record.type === "extension_ui_request") {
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
    if (record.type === "agent_settled")
      void this.logRefreshFailure(session, this.tryRefresh(session))
    this.emit(session, events)
    if (record.type === "turn_end" || record.type === "agent_settled")
      void this.reportUsage(session)
  }

  /** Say what the Session has used, if pi can tell. */
  private async reportUsage(session: Kept) {
    try {
      const usage = await usageOf(session.connection)
      this.emit(session, [{ type: "usage", usage }])
    } catch (error) {
      if (!session.ended)
        this.log(`Session ${session.id}: no usage: ${String(error)}`)
    }
  }

  private tryRefresh(session: Kept): Promise<void> | undefined {
    if (session.refreshing) return session.refreshing
    if (!session.refreshPending || !this.canRefresh(session)) return
    // Reserve the idle child before notifying listeners about run_settled.
    session.refreshing = Promise.resolve().then(async () => {
      try {
        do {
          session.refreshPending = false
          await this.refresh(session)
          // Prompts that arrive during refresh already wait on this reservation.
        } while (session.refreshPending && !this.closed && !session.ended)
      } finally {
        session.refreshing = undefined
      }
    })
    return session.refreshing
  }

  private async logRefreshFailure(session: Kept, refresh?: Promise<void>) {
    try {
      await refresh
    } catch (error) {
      this.log(`Session ${session.id}: model refresh failed: ${String(error)}`)
    }
  }

  private canRefresh(session: Kept) {
    return (
      !this.closed &&
      !session.ended &&
      !session.prompting &&
      !session.translation.working
    )
  }

  private refresh(session: Kept) {
    return requestRefresh(session.connection, {
      reset: () => (session.refreshAcknowledged = false),
      acknowledged: () => session.refreshAcknowledged,
    })
  }

  private ended(session: Kept, exit: ProcessExit) {
    session.ended = true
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
