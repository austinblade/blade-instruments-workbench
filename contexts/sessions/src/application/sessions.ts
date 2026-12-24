import {
  isProgress,
  type CatchUp,
  type Event,
  type LoggedEvent,
  type ModelChoice,
  type Position,
  type SessionSummary,
} from "@workbench/host-api"

import { Session } from "../domain/index.ts"
import type {
  AgentCatalog,
  Agents,
  AttachmentStore,
  Clock,
  ContextStore,
  DefaultModelStore,
  FolderCatalog,
  NamingStore,
  SessionStore,
  SkillCatalog,
  SubagentWorktrees,
  SuggestingStore,
  ToolCatalog,
  WorktreeCatalog,
  WorktreeNames,
} from "./ports/index.ts"
import {
  forgetful,
  memoryAttachments,
  memoryContext,
  memoryDefaults,
  memoryNaming,
  memorySuggesting,
  noAgents,
  noSkills,
} from "./ports/memory.ts"
import { UnknownSession } from "./errors.ts"
import { createChoosing } from "./choosing.ts"
import { LISTED, TIMED } from "./event-kinds.ts"
import { createContextBudget } from "./context-budget.ts"
import { createDelegating } from "./delegating.ts"
import { createListing } from "./listing.ts"
import { createNamedAgents } from "./named-agents.ts"
import { createNaming } from "./naming.ts"
import { createOpening } from "./opening.ts"
import { createOffering } from "./offering.ts"
import { createPlacing } from "./placing.ts"
import { createPrompting, type Run } from "./prompting.ts"
import { createQuestions, type HostQuestion } from "./questions.ts"
import { createRework } from "./rework.ts"
import { createSuggesting } from "./suggesting.ts"
import { createWaking } from "./waking.ts"

export type SessionsOptions = {
  agents: Agents
  /** For a Question's time limit. */
  clock: Clock
  /** The Default Model; none is kept if absent. */
  defaults?: DefaultModelStore
  /** Suggest a next Prompt; on, for this Host only, if absent. */
  suggesting?: SuggestingStore
  /** Name Sessions automatically; on, for this Host only, if absent. */
  naming?: NamingStore
  /** The Context Budget; the default, for this Host only, if absent. */
  context?: ContextStore
  /** Where Sessions are kept between Hosts; for this Host only if absent. */
  store?: SessionStore
  /** Where what Prompts carry is kept; for this Host only if absent. */
  attachments?: AttachmentStore
  /** Which Skills a Session offers; none if absent. */
  skills?: SkillCatalog
  /** Which Named Agents a Session can be; none if absent. */
  namedAgents?: AgentCatalog
  /** Which Agent Tools a Session receives when it opens; none if absent. */
  tools?: ToolCatalog
  /** Where a Subagent that changes files works; its parent's folder if absent. */
  subagentWorktrees?: SubagentWorktrees
  /** Which Session folders are Worktrees; none if absent. */
  worktrees?: WorktreeCatalog
  /** Names Worktrees after their Sessions; none is named if absent. */
  worktreeNames?: WorktreeNames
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
  agents: runtime,
  clock,
  defaults = memoryDefaults(),
  suggesting: suggestingSetting = memorySuggesting(),
  naming: namingSetting = memoryNaming(),
  context = memoryContext(),
  store = forgetful(),
  attachments = memoryAttachments(),
  skills = noSkills(),
  namedAgents = noAgents(),
  tools: extensionTools,
  subagentWorktrees,
  worktrees,
  worktreeNames,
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

  /** Whether the Host is folding in the Sessions an earlier one kept. */
  let loading = true
  const list = () => delegating.listed([...sessions.values()])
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
    if (event.type === "run_settled" && !loading) delegating.settled(session)
  }
  /** Keep what Progress the Session has, before its Run ends or the Host does. */
  const keepProgress = (session: Session) => {
    for (const event of session.progress) record(session, event, true)
  }

  // Every Agent is told where it compacts (context-budget.ts).
  const budget = createContextBudget({
    agents: runtime,
    store: context,
    get: (id) => sessions.get(id),
    find,
    awake: (session) => awake(session),
    record,
  })
  const agents = budget.budgeted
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
  const named = createNamedAgents(namedAgents)
  const delegating = createDelegating({
    clock,
    named,
    get: (id) => sessions.get(id),
    record,
    open: (folder, agent, delegatedBy) => open(folder, { agent, delegatedBy }),
    prompt: (id, text) => prompting.prompt(id, text, "queue"),
    queue: (session, text, reports) => prompting.queue(session, text, reports),
    report: (id, text, reports) => prompting.report(id, text, reports),
    stop: (id, why) => prompting.stopRun(id, why),
    worktrees: subagentWorktrees,
    compactsAt: ({ model }) =>
      budget.budgetFor(
        undefined,
        model ? { ...model, thinking: "off" } : defaults.read()
      ),
  })
  const tools = delegating.tools(extensionTools)
  const waking = createWaking({
    agents,
    listen,
    record,
    offering,
    named,
    tools,
  })
  const awake = waking.awake
  const kept = (session: Session) =>
    !closed && sessions.get(session.id) === session
  const suggesting = createSuggesting({
    agents,
    setting: suggestingSetting,
    kept,
    record,
  })
  const naming = createNaming({
    agents,
    clock,
    setting: namingSetting,
    worktreeNames,
    all: () => [...sessions.values()],
    kept,
    record,
    notify,
  })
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
    const settled = prompting.settling(session, event)
    record(session, settled)
    suggesting.settled(session, settled)
    naming.settled(session, settled)
    prompting.next(session)
  }

  const open = createOpening({
    agents,
    defaults,
    clock,
    offering,
    tools,
    add,
    record,
    listen,
    placed: placing.placed,
    notify,
    compactsAutomatically: budget.compactsAutomatically,
  })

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
      record(session, {
        type: "run_settled",
        interrupted: true,
        at: clock.now(),
      })
  }
  loading = false
  delegating.resume(sessions.values())

  return {
    /**
     * Open a Session whose Agent works in `project`, an absolute path, as
     * the Named Agent `agent` if given, on `model`; or else on the Agent's
     * Model or the Default Model, if it is still offered.
     */
    async open(
      project: string,
      model?: ModelChoice,
      agent?: string
    ): Promise<SessionSummary> {
      const namedAgent = await named.toStart(project, agent)
      return (await open(project, { model, agent: namedAgent })).summary()
    },

    prompt: budget.commanding(prompting.prompt),
    removePrompt: prompting.removePrompt,
    stopRun: (id: string) => prompting.stopRun(id),
    readAttachment: prompting.readAttachment,

    /** The Skills a Session offers, by name. */
    skills: async (id: string) => offering.of(find(id)),

    ...createChoosing({ agents, defaults, find, awake, record }),

    ...suggesting.setting,
    ...naming.setting,
    ...budget.context,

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
      named,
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

    /** Ask the person a Question in a Session, for a tool its Agent waits on. */
    ask: (id: string, question: HostQuestion, signal?: AbortSignal) =>
      questions.ask(find(id), question, signal),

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
