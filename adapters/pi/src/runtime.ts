import type {
  AgentEvent,
  AgentRuntime,
  Capabilities,
  RuntimeSession,
  SignInRequest,
  SignInStep,
  Unsubscribe,
} from "@workbench/agent-runtime"
import type { ProcessExit, ProcessRunner } from "@workbench/sandbox"

import {
  environment,
  piArgs,
  piPaths,
  prepare,
  rpcEntry,
  type LocalModel,
} from "./launch.ts"
import { REFRESH_COMMAND, REFRESHED_ENTRY } from "./model-refresh.ts"
import { requestRefresh } from "./refresh.ts"
import { RpcConnection, type Direction, type PiRecord } from "./rpc.ts"
import { Translation } from "./translate.ts"

/*
 * pi behind the Agent Runtime port (adr/0003, adr/0004): one `pi --mode rpc`
 * child per open Session, started through the Process Runner (adr/0008)
 * and stopped by closing its stdin. A Session's id is the id pi gives it.
 */

export type PiAccounts = Pick<
  AgentRuntime,
  "providers" | "signIn" | "signOut" | "usableBy"
>

export type PiRuntimeOptions = {
  /** Account operations supplied by composition; Sessions never handle Credentials. */
  accounts: PiAccounts
  /** Starts every pi child. */
  runner: ProcessRunner
  /**
   * The adapter's own folder in the Host's State Dir. pi's private agent
   * dir and its Sessions live in it, and nowhere else.
   */
  stateDir: string
  /** A model server on this machine for the Agent to use. */
  localModel?: LocalModel
  /** Whose variables the allowlist picks from: the Host's by default. */
  environment?: Record<string, string | undefined>
  /** The Node that runs pi: the Host's own by default. */
  node?: string
  /** What runs as pi: the pinned package's RPC entry by default. */
  entry?: string
  /** How long a child may take to answer its first command. */
  startTimeoutMs?: number
  /** Where what's dropped, refused or wrong is said. */
  log?: (line: string) => void
  /** Sees every line each child's stream carries, both ways. */
  tap?: (direction: Direction, line: string) => void
}

type Kept = RuntimeSession & {
  connection: RpcConnection
  translation: Translation
  listeners: Set<(event: AgentEvent) => void>
  ended: boolean
  prompting: number
  refreshPending: boolean
  refreshing?: Promise<void>
  refreshAcknowledged: boolean
}

const START_TIMEOUT_MS = 30_000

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

  async open(directory: string): Promise<RuntimeSession> {
    if (this.closed) throw new Error("The Agent Runtime is closed")
    const revision = this.modelRevision
    const { options } = this
    const paths = piPaths(options.stateDir)
    prepare(paths, options.localModel)
    const child = options.runner.start({
      project: directory,
      purpose: "agent",
      command: options.node ?? process.execPath,
      args: piArgs(options.entry ?? rpcEntry(), options.localModel),
      cwd: directory,
      env: environment(options.environment ?? process.env, paths),
    })
    let kept: Kept | undefined
    const connection = new RpcConnection(child, {
      hear: (record) => kept && this.hear(kept, record),
      accepted: (response) => {
        if (
          kept &&
          response.command === "prompt" &&
          response.data.disposition === "started"
        )
          this.emit(kept, kept.translation.started())
      },
      log: this.log,
      tap: options.tap,
    })
    this.opening.add(connection)
    try {
      const state = await within(
        connection.send({ type: "get_state" }),
        options.startTimeoutMs ?? START_TIMEOUT_MS,
        "pi didn't answer in time"
      )
      if (this.closed) throw new Error("The Agent Runtime is closed")
      if (state.command !== "get_state") throw new Error("pi answered oddly")
      kept = {
        id: state.data.sessionId,
        directory,
        connection,
        translation: new Translation(state.data.sessionId, this.log),
        listeners: new Set(),
        ended: false,
        prompting: 0,
        refreshPending: revision !== this.modelRevision,
        refreshAcknowledged: false,
      }
    } catch (error) {
      await connection.stop(1_000)
      throw new Error(`pi didn't start: ${(error as Error).message}`, {
        cause: error,
      })
    } finally {
      this.opening.delete(connection)
    }
    const session = kept
    this.sessions.set(session.id, session)
    void connection.exited.then((exit) => this.ended(session, exit))
    await this.logRefreshFailure(session, this.tryRefresh(session))
    return { id: session.id, directory }
  }

  async prompt(sessionId: string, text: string) {
    if (text.split(" ", 1)[0] === `/${REFRESH_COMMAND}`)
      throw new Error("That command is reserved by the Agent Runtime")
    const session = this.live(sessionId)
    // A prompt in preflight may be about to start even before run_started.
    const steer = session.translation.working || session.prompting > 0
    if (steer) session.translation.steering(text)
    session.prompting++
    try {
      if (session.refreshing)
        await this.logRefreshFailure(session, session.refreshing)
      await session.connection.send({
        type: "prompt",
        message: text,
        ...(steer ? { streamingBehavior: "steer" as const } : {}),
      })
    } finally {
      session.prompting--
      void this.logRefreshFailure(session, this.tryRefresh(session))
    }
  }

  async steer(sessionId: string, text: string) {
    const session = this.live(sessionId)
    if (!session.translation.working && session.prompting === 0)
      throw new Error("No Run is going to steer")
    await this.prompt(sessionId, text)
  }

  async takeBackSteers(sessionId: string) {
    const session = this.live(sessionId)
    const response = await session.connection.send({ type: "clear_queue" })
    if (response.command !== "clear_queue") throw new Error("pi answered oddly")
    const { steering, followUp } = response.data
    // The adapter never queues a follow-up: a queued Prompt waits on the Host.
    if (followUp.length)
      this.log(`Session ${sessionId}: dropped ${followUp.length} follow-ups`)
    session.translation.tookBack(steering)
    return steering
  }

  async stop(sessionId: string) {
    const session = this.live(sessionId)
    if (!session.translation.working) return
    // pi's abort goes on to whatever is still queued (rpc-commands.md).
    await this.takeBackSteers(sessionId)
    await session.connection.send({ type: "abort" })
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
  async availableProviders(sessionId: string): Promise<string[]> {
    const session = this.live(sessionId)
    const response = await session.connection.send({
      type: "get_available_models",
    })
    if (response.command !== "get_available_models")
      throw new Error("pi answered oddly")
    return [...new Set(response.data.models.map((model) => model.provider))]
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
    if (record.type === "extension_ui_request") return this.ask(session, record)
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

  /**
   * An extension asked the person something. The port has no Question
   * yet, so a dialog is cancelled at once rather than leaving the Agent
   * waiting on an answer nobody can give; the rest is dropped.
   */
  private ask(
    session: Kept,
    request: Extract<PiRecord, { type: "extension_ui_request" }>
  ) {
    const dialog = ["select", "confirm", "input", "editor"]
    if (dialog.includes(request.method)) {
      this.log(
        `Session ${session.id}: cancelled pi's ${request.method}: the port has no Question yet`
      )
      session.connection.answer({
        type: "extension_ui_response",
        id: request.id,
        cancelled: true,
      })
    }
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

/** `promise`, unless it takes longer than `ms`. */
function within<T>(promise: Promise<T>, ms: number, message: string) {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}
