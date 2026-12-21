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
import type {
  Agents,
  Clock,
  DefaultModelStore,
  SessionStore,
} from "./ports/index.ts"
import { forgetful, memoryDefaults } from "./ports/memory.ts"
import { CannotResume, NotWaiting, UnknownSession } from "./errors.ts"
import { createListing } from "./listing.ts"
import { createQuestions } from "./questions.ts"

export type SessionsOptions = {
  agents: Agents
  /** For a Question's time limit. */
  clock: Clock
  /** The Default Model; none is kept if absent. */
  defaults?: DefaultModelStore
  /** Where Sessions are kept between Hosts; for this Host only if absent. */
  store?: SessionStore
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

/** What isn't an Event about a Session's Run: whether one is going or starting, and whether a person is stopping it. */
type Run = { going: boolean; stopping: boolean }

/** Events that change how the Rail lists a Session. */
const LISTED = new Set<Event["type"]>([
  "prompted",
  "run_started",
  "run_settled",
  "question_asked",
  "question_answered",
  "renamed",
  "pinned",
  "archived",
  "read",
])

/**
 * The sessions context's use cases: open a Session, prompt it, attach to it
 * from a Position and detach, and list them all. A Session runs whether or
 * not anyone follows it: its Agent's Events are recorded either way.
 *
 * Every Event is kept in the Session Store, and a new Host starts with the
 * Sessions kept there, each asleep: its Agent resumes when it is next used
 * (adr/0010).
 */
export function createSessions({
  agents,
  clock,
  defaults = memoryDefaults(),
  store = forgetful(),
  epoch,
  replayWindow = 1000,
}: SessionsOptions) {
  const sessions = new Map<string, Session>()
  const runs = new Map<string, Run>()
  /** Sessions whose Agent hasn't resumed yet, and those resuming now. */
  const asleep = new Set<string>()
  const waking = new Map<string, Promise<void>>()
  /** Whether the Host has closed: what its Agents say then isn't kept. */
  let closed = false
  let prompts = 0
  const followers = new Map<string, Set<Follower>>()
  const watchers = new Set<(sessions: SessionSummary[]) => void>()

  const list = () => [...sessions.values()].map((s) => s.summary())
  const find = (id: string) => {
    const session = sessions.get(id)
    if (!session) throw new UnknownSession(id)
    return session
  }
  const notify = () => {
    for (const watch of watchers) watch(list())
  }
  const record = (session: Session, event: Event) => {
    // A deleted Session is gone: what its Agent still says isn't kept.
    if (sessions.get(session.id) !== session) return
    store.append(session.id, event)
    const logged = session.record(event)
    for (const follow of followers.get(session.id) ?? []) follow(logged)
    if (LISTED.has(event.type)) notify()
  }

  const questions = createQuestions(agents, record, clock)

  /** A Session joins this Host, empty or folded from its kept Events. */
  const add = (id: string, project: string, events: Event[] = []) => {
    const session = new Session(id, project, epoch, replayWindow)
    for (const event of events) session.record(event)
    sessions.set(id, session)
    followers.set(id, new Set())
    runs.set(id, { going: false, stopping: false })
    return session
  }

  /** Hear a Session's Agent from now on. */
  const listen = (session: Session) =>
    agents.events(session.id, (event) => hear(session, event))

  /** Its Agent, resumed if it is asleep, on what the Session runs on. */
  const awake = (session: Session) => {
    if (!asleep.has(session.id)) return
    let resuming = waking.get(session.id)
    if (!resuming) {
      resuming = (async () => {
        try {
          const model = session.model ?? undefined
          const resumed = await agents.resume(
            session.id,
            session.project,
            model
          )
          listen(session)
          asleep.delete(session.id)
          if (resumed.model && !sameChoice(resumed.model, session.model))
            record(session, { type: "model_chosen", model: resumed.model })
        } catch (error) {
          throw new CannotResume(error)
        } finally {
          waking.delete(session.id)
        }
      })()
      waking.set(session.id, resuming)
    }
    return resuming
  }

  /** A Run starts on `text`: the Waiting Prompt `promptId`, if it was one. */
  const start = async (session: Session, text: string, promptId?: string) => {
    await awake(session)
    const run = runs.get(session.id)!
    run.going = true
    record(session, { type: "prompted", text, promptId, at: clock.now() })
    try {
      await agents.prompt(session.id, text)
    } catch (error) {
      run.going = false
      throw error
    }
  }

  /**
   * What the Agent did. Its thinking is timed by the Host's clock. Once a
   * Run settles, the next waiting starts.
   */
  const hear = (session: Session, event: Event) => {
    if (closed) return
    if (event.type === "question_asked")
      return questions.asked(session, event.question)
    if (event.type === "thinking_text" || event.type === "thinking_ended")
      return record(session, { ...event, at: clock.now() })
    if (event.type !== "run_settled") return record(session, event)
    void questions.end(session)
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

  /**
   * Stop a Session's Run. Nothing waiting is sent: the Waiting Prompts
   * come back, in order, for the Composer.
   */
  const stopRun = async (id: string) => {
    const session = find(id)
    const run = runs.get(id)!
    if (!run.going) return []
    run.stopping = true
    const returned = [...session.waiting]
    for (const { id: promptId } of returned)
      record(session, { type: "prompt_removed", promptId })
    await questions.end(session)
    await agents.stop(id)
    return returned.map((p) => p.text)
  }

  /** A Session leaves the Host for good, and its Agent with it. */
  const drop = async (session: Session) => {
    const { id } = session
    await questions.end(session)
    for (const map of [sessions, followers, runs, waking]) map.delete(id)
    asleep.delete(id)
    await agents.forget(id)
    store.remove(id)
    notify()
  }

  // The Sessions kept by an earlier Host, asleep. A Run it stopped in is
  // over: it ends Interrupted, with any Question it asked, and what waited
  // for it still waits.
  for (const { id, events } of store.load()) {
    const opened = events[0]
    if (opened?.type !== "opened") continue
    const session = add(id, opened.project, events)
    asleep.add(id)
    if (session.status !== "idle")
      record(session, { type: "run_settled", interrupted: true })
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
      const session = add(opened.id, project)
      record(session, { type: "opened", project, at: clock.now() })
      if (opened.model)
        record(session, { type: "model_chosen", model: opened.model })
      listen(session)
      notify()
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
      await awake(session)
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

    stopRun,

    ...createListing({
      find,
      all: () => [...sessions.values()],
      record,
      stop: stopRun,
      drop,
    }),

    /** Answer the Question a Session's Agent waits on. The first answer wins. */
    answerQuestion(id: string, questionId: string, answer: string) {
      return questions.close(find(id), questionId, { answer })
    },

    /** Close the Question a Session's Agent waits on, giving it no answer. */
    dismissQuestion(id: string, questionId: string) {
      return questions.close(find(id), questionId, { unanswered: "dismissed" })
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

    /**
     * The Host is closing. Nothing its Agents say from now on is kept, so
     * closing the Agent Runtime doesn't settle a Run that a new Host will
     * find cut off, nor start what waited for it.
     */
    close() {
      closed = true
      questions.dispose()
    },

    /** Hear the list again whenever a Session opens or its listing changes. */
    watch(listener: (sessions: SessionSummary[]) => void) {
      watchers.add(listener)
      return () => void watchers.delete(listener)
    },
  }
}

export type Sessions = ReturnType<typeof createSessions>

const sameChoice = (a: ModelChoice, b: ModelChoice | null) =>
  !!b &&
  a.providerId === b.providerId &&
  a.modelId === b.modelId &&
  a.thinking === b.thinking
