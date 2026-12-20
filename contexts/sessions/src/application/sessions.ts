import type {
  CatchUp,
  Event,
  LoggedEvent,
  Position,
  SessionSummary,
  Waiting,
} from "@workbench/host-api"

import { Session } from "../domain/index.ts"
import type { Agents } from "./ports/index.ts"

export type SessionsOptions = {
  agents: Agents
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

  /** Steer again with `texts`, which the Agent gave back. */
  const resteer = async (session: Session, texts: string[]) => {
    try {
      for (const text of texts) await agents.steer(session.id, text)
    } catch {
      // The Run settled meanwhile: they start the next Run, as they wait.
    }
  }

  return {
    /** Open a Session whose Agent works in `project`, an absolute path. */
    async open(project: string): Promise<SessionSummary> {
      const opened = await agents.open(project)
      const session = new Session(opened.id, project, epoch, replayWindow)
      sessions.set(session.id, session)
      followers.set(session.id, new Set())
      runs.set(session.id, { going: false, stopping: false })
      session.record({ type: "opened", project })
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
