import type {
  CatchUp,
  Event,
  LoggedEvent,
  Model,
  ModelChoice,
  Position,
  SessionSummary,
  Waiting,
} from "@workbench/host-api"

import { Session } from "../domain/index.ts"
import type { Agents, DefaultModelStore } from "./ports/index.ts"

export type SessionsOptions = {
  agents: Agents
  /** The Default Model; none is kept if absent. */
  defaults?: DefaultModelStore
  /** This run of the Host: every Sequence it numbers is within it. */
  epoch: string
  /** How many of each Session's latest Events are kept for replay. */
  replayWindow?: number
}

/** A Client following a Session: it hears each Event as it is recorded. */
export type Follower = (event: LoggedEvent) => void

export type Attachment = {
  catchUp: CatchUp
  /** Stop following. The Session keeps running. */
  detach(): void
}

export class UnknownSession extends Error {
  constructor(id: string) {
    super(`There is no Session ${id} on this Host`)
  }
}

export class NotWaiting extends Error {
  constructor() {
    super("That Prompt isn't waiting any more: the Agent has it.")
  }
}

/** What isn't an Event about a Session's Run: whether one is going or starting, and whether a person is stopping it. */
type Run = { going: boolean; stopping: boolean }

/** Events that change how the Rail lists a Session. */
const LISTED = new Set<Event["type"]>([
  "prompted",
  "run_started",
  "run_settled",
])

/**
 * The sessions context's use cases: open a Session, prompt it, attach to it
 * from a Position and detach, and list them all. A Session runs whether or
 * not anyone follows it: its Agent's Events are recorded either way.
 */
export function createSessions({
  agents,
  defaults = memoryDefaults(),
  epoch,
  replayWindow = 1000,
}: SessionsOptions) {
  const sessions = new Map<string, Session>()
  const runs = new Map<string, Run>()
  let prompts = 0
  const followers = new Map<string, Set<Follower>>()
  const watchers = new Set<(sessions: SessionSummary[]) => void>()

  const list = () => [...sessions.values()].map((s) => s.summary())
  const find = (id: string) => {
    const session = sessions.get(id)
    if (!session) throw new UnknownSession(id)
    return session
  }
  const record = (session: Session, event: Event) => {
    const logged = session.record(event)
    for (const follow of followers.get(session.id) ?? []) follow(logged)
    if (LISTED.has(event.type)) for (const watch of watchers) watch(list())
  }

  /** A Run starts on `text`: the Waiting Prompt `promptId`, if it was one. */
  const start = async (session: Session, text: string, promptId?: string) => {
    const run = runs.get(session.id)!
    run.going = true
    record(session, { type: "prompted", text, promptId })
    try {
      await agents.prompt(session.id, text)
    } catch (error) {
      run.going = false
      throw error
    }
  }

  /** What the Agent did. Once a Run settles, the next waiting starts. */
  const hear = (session: Session, event: Event) => {
    if (event.type !== "run_settled") return record(session, event)
    const run = runs.get(session.id)!
    record(
      session,
      run.stopping ? { type: "run_settled", stopped: true } : event
    )
    run.going = run.stopping = false
    const next = session.waiting[0]
    if (next) void start(session, next.text, next.id).catch(() => {})
  }

  /** Open on the Default Model, or the Agent Runtime's own if it's gone. */
  const openOnDefault = async (project: string) => {
    const model = defaults.read()
    if (model)
      try {
        return await agents.open(project, model)
      } catch {
        // Its provider was signed out, or no longer offers it.
      }
    return agents.open(project)
  }

  /** Steer again with `texts`, which the Agent gave back. */
  const resteer = async (session: Session, texts: string[]) => {
    try {
      for (const text of texts) await agents.steer(session.id, text)
    } catch {
      // The Run settled meanwhile: they start the next Run, as they wait.
    }
  }

  return {
    /**
     * Open a Session whose Agent works in `project`, an absolute path, on
     * `model`; or else on the Default Model, if it is still offered.
     */
    async open(project: string, model?: ModelChoice): Promise<SessionSummary> {
      const opened = model
        ? await agents.open(project, model)
        : await openOnDefault(project)
      const session = new Session(opened.id, project, epoch, replayWindow)
      sessions.set(session.id, session)
      followers.set(session.id, new Set())
      runs.set(session.id, { going: false, stopping: false })
      session.record({ type: "opened", project })
      if (opened.model)
        session.record({ type: "model_chosen", model: opened.model })
      agents.events(session.id, (event) => hear(session, event))
      for (const watch of watchers) watch(list())
      return session.summary()
    },

    /**
     * Ask a Session's Agent something. While a Run is going it waits, as
     * `waiting` says: a steer goes to the Agent at once, and a queued
     * Prompt starts the next Run.
     */
    async prompt(id: string, text: string, waiting: Waiting = "steer") {
      const session = find(id)
      if (!runs.get(id)!.going) return start(session, text)
      const steers = waiting === "steer" && agents.capabilities.steer
      const promptId = `${id}/p${++prompts}`
      record(session, {
        type: "prompt_waiting",
        promptId,
        text,
        waiting: steers ? "steer" : "queue",
      })
      if (steers) await resteer(session, [text])
    },

    /**
     * Run a Session on `model` from its Agent's next model request. Says
     * what it runs on: the Thinking Level the Model supports.
     */
    async chooseModel(id: string, model: ModelChoice) {
      const session = find(id)
      const chosen = await agents.choose(id, model)
      record(session, { type: "model_chosen", model: chosen })
      return chosen
    },

    /** The Models there are to choose from, and the Default Model. */
    async models(): Promise<{ models: Model[]; default: ModelChoice | null }> {
      const models = (await agents.models()).map((m) => ({
        ...m,
        thinking: [...m.thinking],
      }))
      return { models, default: defaults.read() }
    },

    /** New Sessions open on `model`. Open Sessions don't change. */
    saveDefaultModel(model: ModelChoice) {
      defaults.save(model)
    },

    /** Remove a Waiting Prompt, before the Agent has it. */
    async removePrompt(id: string, promptId: string) {
      const session = find(id)
      const removed = session.waiting.find((p) => p.id === promptId)
      if (!removed) throw new NotWaiting()
      if (removed.waiting === "queue")
        return record(session, { type: "prompt_removed", promptId })
      // The Agent holds its steers: take them all back, and send the rest.
      const unread = await agents.takeBackSteers(id)
      const at = unread.indexOf(removed.text)
      if (at !== -1) {
        unread.splice(at, 1)
        record(session, { type: "prompt_removed", promptId })
      }
      await resteer(session, unread)
      if (at === -1) throw new NotWaiting()
    },

    /**
     * Stop a Session's Run. Nothing waiting is sent: the Waiting Prompts
     * come back, in order, for the Composer.
     */
    async stopRun(id: string) {
      const session = find(id)
      const run = runs.get(id)!
      if (!run.going) return []
      run.stopping = true
      const returned = [...session.waiting]
      for (const { id: promptId } of returned)
        record(session, { type: "prompt_removed", promptId })
      await agents.stop(id)
      return returned.map((p) => p.text)
    },

    /** Follow a Session from `from`, catching up on what was missed. */
    attach(
      id: string,
      from: Position | undefined,
      follow: Follower
    ): Attachment {
      const session = find(id)
      const following = followers.get(id)!
      // Caught up and following in one step, so no Event falls between.
      const catchUp = session.catchUp(from)
      following.add(follow)
      return { catchUp, detach: () => void following.delete(follow) }
    },

    list,

    /** Hear the list again whenever a Session opens or its listing changes. */
    watch(listener: (sessions: SessionSummary[]) => void) {
      watchers.add(listener)
      return () => void watchers.delete(listener)
    },
  }
}

export type Sessions = ReturnType<typeof createSessions>

/** A Default Model kept for this run of the Host only. */
function memoryDefaults(): DefaultModelStore {
  let model: ModelChoice | null = null
  return { read: () => model, save: (chosen) => void (model = chosen) }
}
