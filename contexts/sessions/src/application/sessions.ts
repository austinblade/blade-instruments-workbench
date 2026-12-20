import type {
  CatchUp,
  Event,
  LoggedEvent,
  Position,
  SessionSummary,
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

export class AgentIsWorking extends Error {
  constructor() {
    super("The Agent is working. You can send when the Run settles.")
  }
}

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

  return {
    /** Open a Session whose Agent works in `project`, an absolute path. */
    async open(project: string): Promise<SessionSummary> {
      const opened = await agents.open(project)
      const session = new Session(opened.id, project, epoch, replayWindow)
      sessions.set(session.id, session)
      followers.set(session.id, new Set())
      session.record({ type: "opened", project })
      agents.events(session.id, (event) => record(session, event))
      for (const watch of watchers) watch(list())
      return session.summary()
    },

    /** Ask a Session's Agent something; refused while it is working. */
    async prompt(id: string, text: string) {
      const session = find(id)
      if (session.status === "working") throw new AgentIsWorking()
      record(session, { type: "prompted", text })
      await agents.prompt(id, text)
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
