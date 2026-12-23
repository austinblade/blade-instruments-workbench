import {
  isProgress,
  type CatchUp,
  type Event,
  type LoggedEvent,
  type Model,
  type ModelChoice,
  type Position,
  type SessionSummary,
} from "@workbench/host-api"

import { Session } from "../domain/index.ts"
import type {
  Agents,
  AttachmentStore,
  Clock,
  DefaultModelStore,
  FolderCatalog,
  SessionStore,
  SkillCatalog,
  ToolCatalog,
  WorktreeCatalog,
} from "./ports/index.ts"
import {
  forgetful,
  memoryAttachments,
  memoryDefaults,
  noSkills,
} from "./ports/memory.ts"
import { UnknownSession } from "./errors.ts"
import { createListing } from "./listing.ts"
import { createOffering, forRuntime } from "./offering.ts"
import { createPlacing } from "./placing.ts"
import { createPrompting, type Run } from "./prompting.ts"
import { createQuestions } from "./questions.ts"
import { createRework } from "./rework.ts"
import { createWaking } from "./waking.ts"

export type SessionsOptions = {
  agents: Agents
  /** For a Question's time limit. */
  clock: Clock
  /** The Default Model; none is kept if absent. */
  defaults?: DefaultModelStore
  /** Where Sessions are kept between Hosts; for this Host only if absent. */
  store?: SessionStore
  /** Where what Prompts carry is kept; for this Host only if absent. */
  attachments?: AttachmentStore
  /** Which Skills a Session offers; none if absent. */
  skills?: SkillCatalog
  /** Which Agent Tools a Session receives when it opens; none if absent. */
  tools?: ToolCatalog
  /** Which Session folders are Worktrees; none if absent. */
  worktrees?: WorktreeCatalog
  /** Session folders' real names; each kept as it was if absent. */
  folders?: FolderCatalog
  /** Release capabilities tied to a deleted Session. */
  onDrop?(id: string): void
  /** This run of the Host: every Sequence it numbers is within it. */
  epoch: string
  /** How many of each Session's latest Events are kept for replay. */
  replayWindow?: number
}

/** A Client following a Session: it hears each Event as it is recorded. */
export type Follower = (event: LoggedEvent) => void

export type Hold = {
  catchUp: CatchUp
  /** Stop following. The Session keeps running. */
  detach(): void
}

/** Events the Host stamps with when they happened. */
const TIMED = new Set<Event["type"]>([
  "thinking_text",
  "thinking_ended",
  "tool_call_started",
  "tool_call_ended",
])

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
  attachments = memoryAttachments(),
  skills = noSkills(),
  tools,
  worktrees,
  folders,
  onDrop,
  epoch,
  replayWindow = 1000,
}: SessionsOptions) {
  const sessions = new Map<string, Session>()
  const runs = new Map<string, Run>()
  /** Whether the Host has closed: what its Agents say then isn't kept. */
  let closed = false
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
  /** Keep an Event, and tell those following; Progress is only told. */
  const record = (
    session: Session,
    event: Event,
    keep = !isProgress(event)
  ) => {
    // A deleted Session is gone: what its Agent still says isn't kept.
    if (sessions.get(session.id) !== session) return
    if (keep) store.append(session.id, event)
    const logged = keep ? session.record(event) : session.pass(event)
    for (const follow of followers.get(session.id) ?? []) follow(logged)
    if (LISTED.has(event.type)) notify()
  }
  /** Keep what Progress the Session has, before its Run ends or the Host does. */
  const keepProgress = (session: Session) => {
    for (const event of session.progress) record(session, event, true)
  }

  const questions = createQuestions(agents, record, clock)
  const placing = createPlacing({ worktrees, folders }, notify)

  /** A Session joins this Host, empty or folded from its kept Events. */
  const add = (id: string, project: string, events: Event[] = []) => {
    const session = new Session(id, project, epoch, replayWindow)
    for (const event of events) session.record(event)
    sessions.set(id, session)
    followers.set(id, new Set())
    runs.set(id, { going: false, stopping: false })
    placing.place(session)
    return session
  }

  /** Hear a Session's Agent from now on. */
  const listen = (session: Session) =>
    agents.events(session.id, (event) => hear(session, event))

  const offering = createOffering(skills)
  const waking = createWaking({ agents, listen, record, offering, tools })
  const awake = waking.awake
  const prompting = createPrompting({
    agents,
    clock,
    attachments,
    runs,
    find,
    record,
    awake,
    offering,
    endQuestion: (session) => questions.end(session),
  })

  /**
   * What the Agent did. Its thinking and Tool Calls are timed by the Host's
   * clock. Once a Run settles, the next waiting starts.
   */
  const hear = (session: Session, event: Event) => {
    if (closed) return
    if (event.type === "question_asked")
      return questions.asked(session, event.question)
    if (TIMED.has(event.type))
      return record(session, { ...event, at: clock.now() } as Event)
    if (event.type !== "run_settled") return record(session, event)
    void questions.end(session)
    keepProgress(session)
    const run = runs.get(session.id)!
    record(
      session,
      run.stopping ? { type: "run_settled", stopped: true } : event
    )
    run.going = run.stopping = false
    prompting.next(session)
  }

  /**
   * Open on `model`; or else on the Default Model, or the Agent Runtime's
   * own if it's gone. Its Agent is offered `offered`.
   */
  const openOn = async (
    project: string,
    model: ModelChoice | undefined,
    offered: Parameters<typeof forRuntime>[0],
    sessionTools?: Awaited<ReturnType<ToolCatalog["forProject"]>>
  ) => {
    const opening = { skills: forRuntime(offered), tools: sessionTools }
    if (model) return agents.open(project, { ...opening, model })
    const preferred = defaults.read()
    if (preferred)
      try {
        return await agents.open(project, { ...opening, model: preferred })
      } catch {
        // Its provider was signed out, or no longer offers it.
      }
    return agents.open(project, opening)
  }

  /** A Session leaves the Host for good, and its Agent with it. */
  const drop = async (session: Session) => {
    const { id } = session
    await questions.end(session)
    for (const map of [sessions, followers, runs]) map.delete(id)
    waking.forget(id)
    placing.forget(id)
    await agents.forget(id)
    store.remove(id)
    attachments.remove(id)
    onDrop?.(id)
    notify()
  }

  // The Sessions kept by an earlier Host, asleep. A Run it stopped in is
  // over: it ends Interrupted, with any Question it asked, and what waited
  // for it still waits.
  for (const { id, events } of store.load()) {
    const opened = events[0]
    if (opened?.type !== "opened") continue
    const session = add(id, opened.project, events)
    waking.sleep(id)
    if (session.status !== "idle")
      record(session, { type: "run_settled", interrupted: true })
  }

  return {
    /**
     * Open a Session whose Agent works in `project`, an absolute path, on
     * `model`; or else on the Default Model, if it is still offered.
     */
    async open(project: string, model?: ModelChoice): Promise<SessionSummary> {
      const offered = await offering.forProject(project)
      const sessionTools = await tools?.forProject(project)
      const opened = await openOn(project, model, offered, sessionTools)
      const session = add(opened.id, project)
      offering.keep(session, offered)
      record(session, {
        type: "opened",
        project,
        at: clock.now(),
        ...(sessionTools && { enabledExtensions: sessionTools.enabledIds }),
      })
      if (opened.model)
        record(session, { type: "model_chosen", model: opened.model })
      listen(session)
      await placing.placed(session.id)
      notify()
      return session.summary()
    },

    prompt: prompting.prompt,
    removePrompt: prompting.removePrompt,
    stopRun: prompting.stopRun,
    readAttachment: prompting.readAttachment,

    /** The Skills a Session offers, by name. */
    skills: async (id: string) => offering.of(find(id)),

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

    ...createListing({
      find,
      all: () => [...sessions.values()],
      record,
      stop: prompting.stopRun,
      drop,
    }),

    ...createRework({
      agents,
      clock,
      attachments,
      offering,
      tools,
      find,
      add,
      listen,
      record,
      notify,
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
    attach(id: string, from: Position | undefined, follow: Follower): Hold {
      const session = find(id)
      const following = followers.get(id)!
      // Caught up and following in one step, so no Event falls between.
      const catchUp = session.catchUp(from)
      following.add(follow)
      return { catchUp, detach: () => void following.delete(follow) }
    },

    list,

    /** Project and Extension offering of an existing Session. */
    describe(id: string) {
      return find(id).summary()
    },

    /**
     * The Host is closing. Nothing its Agents say from now on is kept, so
     * closing the Agent Runtime doesn't settle a Run that a new Host will
     * find cut off, nor start what waited for it.
     */
    close() {
      for (const session of sessions.values()) keepProgress(session)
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
