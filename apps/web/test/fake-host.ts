import {
  ClientMessage,
  emptyConversation,
  foldEvent,
  type CatchUp,
  type Command,
  type Conversation,
  type Event,
  type HostEndpoint,
  type HostMessage,
  type LoggedEvent,
  type ModelChoice,
  type NewAttachment,
  type SandboxSite,
  type SessionSummary,
  type Usage,
} from "@workbench/host-api"

import { FakeAccounts } from "./fake-accounts"
import { FakeAgents } from "./fake-agents"
import { FakeAgent, type Script } from "./fake-agent"
import { FakeContext } from "./fake-context"
import { FakeExtensions } from "./fake-extensions"
import { FakeFolders } from "./fake-folders"
import { archive, fresh, listed, runListing, unlisted } from "./fake-listing"
import { FakeModels } from "./fake-models"
import { runRework } from "./fake-rework"
import { askingSession, interruptedSession } from "./fake-scenes"
import { FakeSettings } from "./fake-settings"
import { FakeSkills } from "./fake-skills"
import { FakeSourceControl } from "./fake-source-control"
import { FakeTerminals } from "./fake-terminals"

/** The `@web` Seam: a scripted Host behind the real Client's in-memory transport. */

type Kept = {
  summary: SessionSummary
  log: LoggedEvent[]
  conversation: Conversation
}

export class FakeHost implements HostEndpoint {
  readonly epoch = "web-epoch"
  /** The home `~` means on this Host. */
  readonly home = "/Users/person"
  private sessions = new Map<string, Kept>()
  private readonly sends = new Set<(message: HostMessage) => void>()
  private readonly followers = new Map<string, Set<(m: HostMessage) => void>>()
  private ids = 0
  /** The Host's clock: it ticks once for each Event, so order is plain. */
  private now = 0
  /** Its Model Providers, and which it is signed in to. */
  readonly accounts = new FakeAccounts(() => this.broadcastProviders())
  /** The Models its signed-in providers offer, and its Default Model. */
  readonly models = new FakeModels(() => this.accounts.list)
  /** What it keeps for every Client: its Default Model, and more. */
  readonly settings = new FakeSettings(this.models)
  /** Whether it sandboxes its Agents; unsaid where a Scenario doesn't care. */
  sandboxed: boolean | undefined
  /** The model providers' Sites its sandboxed Agents reach, beside npm's and GitHub's. */
  providerSites: SandboxSite[] = []
  /** Its Agent, which replies as a Scenario scripts it. */
  readonly agent = new FakeAgent({
    record: (sessionId, event) => this.record(sessionId, event),
    conversation: (sessionId) => this.find(sessionId).conversation,
    skillOf: (sessionId, text) =>
      this.skills
        .offered(this.find(sessionId).summary.project)
        .find((s) => text === `/${s.name}` || text.startsWith(`/${s.name} `))
        ?.name,
  })
  readonly context = new FakeContext((id, event) => this.record(id, event))
  readonly skills = new FakeSkills()
  readonly agents = new FakeAgents()
  readonly folders = new FakeFolders(this.home)
  readonly sourceControl = new FakeSourceControl(this.home)
  readonly terminals = new FakeTerminals(this.home)
  readonly extensions = new FakeExtensions(
    (path) => this.resolve(path),
    (message) => {
      for (const send of this.sends) send(message)
    },
    (sessionId) => this.find(sessionId).summary.project
  )
  readonly openedWith: { project: string; text: string; sessionId: string }[] =
    []

  /** The Project at `path` holds `files`, in the order the Host ranks them. */
  holds(path: string, files: string[]) {
    this.folders.holds(path, files)
  }
  setActiveAt(sessionId: string, activeAt: number) {
    this.find(sessionId).summary.activeAt = activeAt
    this.broadcast()
  }
  /** The Host lists `sessionId` first, as one that opened sooner would be. */
  listFirst(sessionId: string) {
    const rest = [...this.sessions].filter(([id]) => id !== sessionId)
    this.sessions = new Map([[sessionId, this.find(sessionId)], ...rest])
    this.broadcast()
  }
  private resolve(path: string) {
    return this.folders.resolve(path)
  }

  /**
   * A Session in the Project at `path`, as if a Client had opened it: on
   * `model`, or else the Default Model or the first one offered; as the
   * Named Agent `agent`, if given.
   */
  openSession(
    path: string,
    model?: ModelChoice,
    forkedFrom?: string,
    agent?: string,
    delegatedBy?: { sessionId: string; delegationId: string; order: number }
  ) {
    const id = `session-${++this.ids}`
    const project = this.resolve(path)
    this.sessions.set(id, {
      summary: {
        ...unlisted(id, project, this.sandboxed, this.providerSites),
        enabledExtensions: this.extensions.offered(project),
      },
      log: [],
      conversation: emptyConversation,
    })
    this.record(id, {
      type: "opened",
      project,
      ...(forkedFrom && { forkedFrom }),
      ...(agent && { agent }),
      ...(delegatedBy && { delegatedBy }),
    })
    const runsOn = this.models.resolve(model)
    if (runsOn) this.record(id, { type: "model_chosen", model: runsOn })
    this.broadcast()
    return id
  }

  /** A Session in `path`, named by its first Prompt, `name`, carrying `carries`. */
  namedSession(path: string, name: string, carries?: NewAttachment[]) {
    const id = this.openSession(path)
    this.agent.prompt(id, name, undefined, carries)
    return id
  }

  /** What each Prompt the Agent started a Run on carried, and its text. */
  prompted(sessionId: string) {
    return this.find(sessionId).log.flatMap(({ event }) =>
      event.type === "prompted"
        ? [{ text: event.text, attachments: event.attachments ?? [] }]
        : []
    )
  }

  /** A Session in `path`, named `name`, whose Agent works until let reply. */
  workingSession(path: string, name: string) {
    const id = this.openSession(path)
    this.willReply(["Done."], "before")
    this.agent.prompt(id, name)
    return id
  }

  /** What happens in a Session, Event by Event, as its Agent did it. */
  happen(sessionId: string, ...events: Event[]) {
    for (const event of events) this.record(sessionId, event)
  }

  /** Whether a Session's Run finished and no one has read it since. */
  unread = (sessionId: string) => this.find(sessionId).summary.unread

  /** What the Rail calls a Session. */
  nameOf = (sessionId: string) => this.find(sessionId).summary.name ?? ""

  archive(sessionId: string) {
    archive(this.listing, sessionId, true)
  }

  /** The Session runs on `model`, at the level it supports nearest. */
  chooseModel(sessionId: string, model: ModelChoice) {
    const runsOn = this.models.resolve(model)!
    this.record(sessionId, { type: "model_chosen", model: runsOn })
    return runsOn
  }

  summary = (sessionId: string) => this.sessions.get(sessionId)?.summary

  /** The Agent says what the Session has used. */
  reportUsage = (sessionId: string, usage: Usage) =>
    this.record(sessionId, { type: "usage", usage })

  /** The Session's Agent is working on a Prompt, until I let it reply. */
  startWorking(sessionId: string) {
    this.willReply(["Done."], "before")
    this.agent.prompt(sessionId, "Add a --json flag")
  }

  /** A Session whose Run a restart of the Host cut off (fake-scenes.ts). */
  interruptedSession = (path: string) => interruptedSession(this, path)

  /** A Session whose Agent asks `title`, to choose (fake-scenes.ts). */
  askingSession = (path: string, title: string, choices: string[]) =>
    askingSession(this, path, title, choices)

  /** Answer the Question a Session's Agent waits on, as any Client may. */
  answer(sessionId: string, answer?: string) {
    const question = this.find(sessionId).conversation.question
    if (!question) throw new Error("That Question was already answered.")
    this.record(sessionId, {
      type: "question_answered",
      questionId: question.id,
      ...(answer === undefined ? { unanswered: "dismissed" } : { answer }),
    })
  }

  /** The Agent's reply to the next Prompt, part by part. */
  willReply(parts: string[], pause: Script["pause"] = "none") {
    this.agent.willReply(parts, pause)
  }

  /** The Agent goes on from where it waits. */
  letReply() {
    this.agent.letReply()
  }

  get waiting() {
    return this.agent.waiting
  }

  // ---- The Host API ----------------------------------------------------------

  connect(send: (message: HostMessage) => void) {
    this.sends.add(send)
    send({ type: "hello", epoch: this.epoch })
    send({ type: "sessions", sessions: this.list() })
    send({ type: "providers", providers: this.accounts.list })
    const following = new Set<string>()
    return {
      receive: (raw: unknown) => {
        const { id, command } = ClientMessage.parse(raw)
        this.run(command, send, following).then(
          (result) => send({ type: "reply", id, result }),
          (error: Error) => send({ type: "failed", id, error: error.message })
        )
      },
      close: () => {
        this.sends.delete(send)
        this.terminals.detachSend(send)
        for (const sessionId of following)
          this.followers.get(sessionId)?.delete(send)
      },
    }
  }

  private async run(
    command: Command,
    send: (message: HostMessage) => void,
    following: Set<string>
  ): Promise<unknown> {
    switch (command.type) {
      case "open_session": {
        const resolved = this.folders.checkOpen(command.project)
        const sessionId = this.openSession(
          command.project,
          command.model,
          undefined,
          command.agent
        )
        if (command.prompt) {
          this.openedWith.push({
            project: resolved,
            text: command.prompt.text,
            sessionId,
          })
          this.agent.prompt(
            sessionId,
            command.prompt.text,
            undefined,
            command.prompt.attachments
          )
        }
        return { sessionId }
      }
      case "choose_model":
        return { model: this.chooseModel(command.sessionId, command.model) }
      case "list_sessions":
        return { sessions: this.list() }
      case "attach": {
        const followers = this.followers.get(command.sessionId) ?? new Set()
        this.followers.set(command.sessionId, followers.add(send))
        following.add(command.sessionId)
        return this.catchUp(command.sessionId)
      }
      case "detach":
        this.followers.get(command.sessionId)?.delete(send)
        following.delete(command.sessionId)
        return {}
      default:
        return this.runDelegated(command, send)
    }
  }

  private runDelegated(command: Command, send: (m: HostMessage) => void) {
    return (
      this.settings.run(command) ??
      this.extensions.run(command) ??
      this.context.run(command) ??
      this.agents.run(command, (path) => this.resolve(path)) ??
      this.terminals.run(command, send) ??
      this.sourceControl.run(command) ??
      this.folders.run(
        command,
        this.skills,
        (id) => this.find(id).summary.project
      ) ??
      this.agent.run(command) ??
      runRework(command, {
        ...this.listing,
        log: (id) => this.find(id).log,
        openFork: (p, from) => this.openSession(p, undefined, from),
      }) ??
      runListing(command, this.listing) ??
      this.runQuestions(command, send)
    )
  }

  /** The FakeHost, as its listing commands reach it (fake-listing.ts). */
  private readonly listing = {
    summaries: () => this.list(),
    summary: (sessionId: string) => this.find(sessionId).summary,
    record: (sessionId: string, event: Event) => this.record(sessionId, event),
    stop: (sessionId: string) => void this.agent.stop(sessionId),
    remove: (sessionId: string) => {
      this.sessions.delete(sessionId)
      this.followers.delete(sessionId)
      this.broadcast()
    },
  }

  private runQuestions(command: Command, send: (m: HostMessage) => void) {
    if (
      command.type === "answer_question" ||
      command.type === "dismiss_question"
    ) {
      this.answerOnly(command.sessionId, command.questionId)
      this.answer(
        command.sessionId,
        "answer" in command ? command.answer : undefined
      )
      return {}
    }
    return this.accounts.run(command, send)
  }

  private answerOnly(sessionId: string, questionId: string) {
    if (this.find(sessionId).conversation.question?.id !== questionId)
      throw new Error("That Question was already answered.")
  }

  private catchUp(sessionId: string): CatchUp {
    return fresh(this.epoch, this.find(sessionId))
  }

  private record(sessionId: string, event: Event) {
    const kept = this.find(sessionId)
    const logged: LoggedEvent = {
      sessionId,
      epoch: this.epoch,
      sequence: kept.log.length + 1,
      event,
    }
    kept.log.push(logged)
    kept.conversation = foldEvent(kept.conversation, event)
    listed(kept.summary, event, ++this.now, kept.conversation)
    for (const send of this.followers.get(sessionId) ?? [])
      send({ type: "event", event: logged })
    if (event.type !== "message_text") this.broadcast()
  }

  private list() {
    return [...this.sessions.values()].map((kept) => ({ ...kept.summary }))
  }

  private broadcastProviders() {
    for (const send of this.sends)
      send({ type: "providers", providers: this.accounts.list })
  }
  private broadcast() {
    for (const send of this.sends)
      send({ type: "sessions", sessions: this.list() })
  }
  private find(sessionId: string) {
    const kept = this.sessions.get(sessionId)
    if (!kept) throw new Error(`There is no Session ${sessionId} on this Host`)
    return kept
  }
}
