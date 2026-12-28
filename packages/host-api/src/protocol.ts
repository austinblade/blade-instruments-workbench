import { z } from "zod"

import { ModelProvider, SignIn, SignInUsing } from "./accounts.ts"
import { FolderAgent, NamedAgent } from "./agents.ts"
import { Attachment, NewAttachment } from "./attachments.ts"
import { BrowserCommands, BrowserMessages, BrowserResults } from "./browser.ts"
import { ContextCommands, ContextResults } from "./context.ts"
import { Conversation, Status } from "./conversation-items.ts"
import { LoggedEvent, Position, SessionId, Waiting } from "./events.ts"
import { SessionSandbox } from "./sandbox.ts"
import { SubagentSummary } from "./subagents.ts"
import {
  ExtensionCommands,
  ExtensionMessages,
  ExtensionResults,
} from "./extensions.ts"
import { ModelChoice, Usage } from "./models.ts"
import { SettingCommands, SettingResults } from "./settings.ts"
import { FolderSkill, Skill } from "./skills.ts"
import {
  SourceControlCommands,
  SourceControlResults,
} from "./source-control.ts"
import {
  TerminalCommands,
  TerminalMessages,
  TerminalResults,
} from "./terminals.ts"

/*
 * What a Client and a Host say to each other over one connection
 * (adr/0001). A Client sends commands, each with an id; the Host answers
 * each by its id, and pushes Events and the Session list as they change.
 */

/**
 * A Session as the Rail lists it: its Project, its name and Status, whether
 * it is pinned or archived, and when it was last active.
 */
export const SessionSummary = z.object({
  id: SessionId,
  /** The Project's folder on the Host, as an absolute path. */
  project: z.string(),
  /**
   * If that folder is a Worktree: its repository's main working tree, as
   * an absolute path, and the branch it is on. The Rail lists the Session
   * inside the repository's Project, under its branch.
   */
  worktree: z.object({ repository: z.string(), branch: z.string() }).optional(),
  /** Extensions offered to this Session when it opened. */
  enabledExtensions: z.array(z.string()).optional(),
  /** The name a person gave it, or else its first Prompt; null before either. */
  name: z.string().nullable(),
  status: Status,
  pinned: z.boolean(),
  archived: z.boolean(),
  /** When it was opened or last prompted, in ms since the epoch; 0 if unknown. */
  activeAt: z.number(),
  /** Its Run finished on its own, and no one has read it since. */
  unread: z.boolean(),
  /** What the Question its Agent waits on asks, if it waits on one. */
  question: z.string().nullable(),
  /** The Session this one was forked or cloned from, if any. */
  forkedFrom: SessionId.optional(),
  /** The Named Agent its Agent is, if not the Default Agent. */
  agent: z.string().optional(),
  /** What it runs on, if anything yet. */
  model: ModelChoice.optional(),
  /** A Subagent's: the Session that delegated to it, and its Delegation. */
  subagent: SubagentSummary.optional(),
  /** What it has used, as its Agent last said, if it has said. */
  usage: Usage.optional(),
  /** How many times its Agent has compacted, if it has. */
  compactions: z.number().int().positive().optional(),
  /** What a Subagent of this Session's asks, if one waits on a Question. */
  subagentQuestion: z.string().optional(),
  /** Whether its Agent is sandboxed, and to what; unsaid by a Host that doesn't say. */
  sandbox: SessionSandbox.optional(),
})
export type SessionSummary = z.infer<typeof SessionSummary>

/**
 * How an attaching Client catches up: by replay of what it missed, on the
 * same Epoch and within the Event Log's window; or else from a fresh state,
 * the conversation as of `position`.
 */
export const CatchUp = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("replay"), events: z.array(LoggedEvent) }),
  z.object({
    kind: z.literal("fresh"),
    position: Position,
    conversation: Conversation,
  }),
])
export type CatchUp = z.infer<typeof CatchUp>

/** A Waiting Prompt a Stop gave back, for the Composer. */
export const ReturnedPrompt = z.object({
  text: z.string(),
  attachments: z.array(Attachment),
})
export type ReturnedPrompt = z.infer<typeof ReturnedPrompt>

// ---- Commands, and what each answers ---------------------------------------

export const Command = z.discriminatedUnion("type", [
  /**
   * Open a Session in a Project: `project` is a folder on the Host. It runs
   * on `model` if given, or else its `agent`'s, or else the Default Model.
   * With `agent`, its Agent is that Named Agent, one offered to start as.
   * With `prompt`, it sends the first Prompt in the same command.
   */
  z.object({
    type: z.literal("open_session"),
    project: z.string().min(1),
    model: ModelChoice.optional(),
    agent: z.string().min(1).optional(),
    prompt: z
      .object({
        text: z.string(),
        attachments: z.array(NewAttachment).optional(),
      })
      .optional(),
  }),
  /** Run a Session on `model` from its Agent's next model request. */
  z.object({
    type: z.literal("choose_model"),
    sessionId: SessionId,
    model: ModelChoice,
  }),
  /**
   * Ask a Session's Agent something: `text`, and what it carries. While it
   * works, the Prompt waits as `waiting` says: it steers by default. It
   * needs text or an Attachment.
   */
  z.object({
    type: z.literal("prompt"),
    sessionId: SessionId,
    text: z.string(),
    attachments: z.array(NewAttachment).optional(),
    waiting: Waiting.optional(),
  }),
  /** An Attachment's content, base64, as the Host keeps it. */
  z.object({
    type: z.literal("read_attachment"),
    sessionId: SessionId,
    attachmentId: z.string().min(1),
  }),
  /** Remove a Waiting Prompt before it is delivered. */
  z.object({
    type: z.literal("remove_prompt"),
    sessionId: SessionId,
    promptId: z.string().min(1),
  }),
  /** Stop a Session's Run. Its Waiting Prompts come back, in order. */
  z.object({ type: z.literal("stop_run"), sessionId: SessionId }),
  /** Answer the Question a Session's Agent waits on. The first answer wins. */
  z.object({
    type: z.literal("answer_question"),
    sessionId: SessionId,
    questionId: z.string().min(1),
    answer: z.string(),
  }),
  /** Close the Question a Session's Agent waits on, giving it no answer. */
  z.object({
    type: z.literal("dismiss_question"),
    sessionId: SessionId,
    questionId: z.string().min(1),
  }),
  z.object({ type: z.literal("list_sessions") }),
  /** Name a Session. Its first Prompt no longer names it. */
  z.object({
    type: z.literal("rename_session"),
    sessionId: SessionId,
    name: z.string().trim().min(1),
  }),
  z.object({
    type: z.literal("pin_session"),
    sessionId: SessionId,
    pinned: z.boolean(),
  }),
  /** Archive a Session, stopping its Run and unpinning it; or restore it. */
  z.object({
    type: z.literal("archive_session"),
    sessionId: SessionId,
    archived: z.boolean(),
  }),
  /** Delete a Session from the Host for good, stopping its Agent first. */
  z.object({ type: z.literal("delete_session"), sessionId: SessionId }),
  /** Archive every Session in a Project. */
  z.object({ type: z.literal("archive_project"), project: z.string().min(1) }),
  /** Delete every Session in a Project. Its folder is never touched. */
  z.object({ type: z.literal("delete_project"), project: z.string().min(1) }),
  /** A person read a Session: what its Agent finished is no longer unread. */
  z.object({ type: z.literal("read_session"), sessionId: SessionId }),
  /** Follow a Session, from the last Position seen if there is one. */
  z.object({
    type: z.literal("attach"),
    sessionId: SessionId,
    from: Position.optional(),
  }),
  z.object({ type: z.literal("detach"), sessionId: SessionId }),
  /**
   * The Stop command: the Host answers, lets every Client go and exits
   * (adr/0001). Its Sessions stop with it.
   */
  z.object({ type: z.literal("stop_host") }),
  /** Every Model Provider, and which the Host is signed in to. */
  z.object({ type: z.literal("list_providers") }),
  /**
   * Start a Sign-in. This Client follows it as `sign_in` pushes; it is
   * cancelled if this Client goes first.
   */
  z.object({
    type: z.literal("sign_in"),
    provider: z.string().min(1),
    using: SignInUsing,
  }),
  /** A code the person pasted back from the provider's page. */
  z.object({
    type: z.literal("answer_sign_in"),
    signInId: z.string().min(1),
    code: z.string().min(1),
  }),
  z.object({ type: z.literal("cancel_sign_in"), signInId: z.string().min(1) }),
  z.object({ type: z.literal("sign_out"), provider: z.string().min(1) }),
  /**
   * Find the Project Files in a Project whose names best match `query`,
   * best first, as `@` does in the Composer. `project` is a folder on the
   * Host, as for open_session.
   */
  z.object({
    type: z.literal("find_files"),
    project: z.string().min(1),
    query: z.string(),
  }),
  /**
   * The Skills a Session offers, by name: the Host's and its Project's,
   * the Project's winning a name both have.
   */
  z.object({ type: z.literal("list_skills"), sessionId: SessionId }),
  /**
   * The Skills a new Session in `project` would offer, by name, before a
   * Session exists.
   */
  z.object({
    type: z.literal("list_project_skills"),
    project: z.string().min(1),
  }),
  /** The Host's own skills folder, and every Skill in it. */
  z.object({ type: z.literal("list_host_skills") }),
  /**
   * The Named Agents a new Session in `project` would offer, by name: the
   * Host's and the Project's, the Project's winning a name both have.
   */
  z.object({
    type: z.literal("list_project_agents"),
    project: z.string().min(1),
  }),
  /** The Host's own agents folder, and every Named Agent in it. */
  z.object({ type: z.literal("list_host_agents") }),
  /**
   * The visible subfolders of `path` on the Host, or the Host's home when
   * omitted, for choosing a Project.
   */
  z.object({
    type: z.literal("list_folders"),
    path: z.string().optional(),
  }),
  /** The current git branch of `project`, or null when not a git repo. */
  z.object({
    type: z.literal("project_branch"),
    project: z.string().min(1),
  }),
  /**
   * Fork a Session before its `promptIndex`-th Prompt (0-based), into a new
   * Session in the same Project. Refused while a Run is going.
   */
  z.object({
    type: z.literal("fork_session"),
    sessionId: SessionId,
    promptIndex: z.number().int().nonnegative(),
  }),
  /**
   * Clone a Session at its current end, into a new Session in the same
   * Project. Refused while a Run is going.
   */
  z.object({ type: z.literal("clone_session"), sessionId: SessionId }),
  /** Export a Session's Conversation as one self-contained HTML file. */
  z.object({ type: z.literal("export_session"), sessionId: SessionId }),
  ...SourceControlCommands,
  ...TerminalCommands,
  ...SettingCommands,
  ...ContextCommands,
  ...ExtensionCommands,
  ...BrowserCommands,
])
export type Command = z.infer<typeof Command>
export type CommandType = Command["type"]

export const Results = {
  open_session: z.object({ sessionId: SessionId }),
  choose_model: z.object({ model: ModelChoice }),
  prompt: z.object({}),
  remove_prompt: z.object({}),
  read_attachment: z.object({ data: z.string() }),
  stop_run: z.object({ returned: z.array(ReturnedPrompt) }),
  answer_question: z.object({}),
  dismiss_question: z.object({}),
  list_sessions: z.object({ sessions: z.array(SessionSummary) }),
  rename_session: z.object({}),
  pin_session: z.object({}),
  archive_session: z.object({}),
  delete_session: z.object({}),
  archive_project: z.object({}),
  delete_project: z.object({}),
  read_session: z.object({}),
  attach: CatchUp,
  detach: z.object({}),
  stop_host: z.object({}),
  list_providers: z.object({ providers: z.array(ModelProvider) }),
  sign_in: z.object({ signIn: SignIn }),
  answer_sign_in: z.object({}),
  cancel_sign_in: z.object({}),
  sign_out: z.object({}),
  /** Paths relative to the Project's folder, with forward slashes. */
  find_files: z.object({ files: z.array(z.string()) }),
  list_skills: z.object({ skills: z.array(Skill) }),
  list_project_skills: z.object({ skills: z.array(Skill) }),
  /** `folder` is an absolute path on the Host. Skills are by name. */
  list_host_skills: z.object({
    folder: z.string(),
    skills: z.array(FolderSkill),
  }),
  list_project_agents: z.object({ agents: z.array(NamedAgent) }),
  /** `folder` is an absolute path on the Host. Agents are by name. */
  list_host_agents: z.object({
    folder: z.string(),
    agents: z.array(FolderAgent),
  }),
  list_folders: z.object({
    path: z.string(),
    parent: z.string().nullable(),
    home: z.string(),
    folders: z.array(z.string()),
  }),
  project_branch: z.object({ branch: z.string().nullable() }),
  fork_session: z.object({ sessionId: SessionId }),
  clone_session: z.object({ sessionId: SessionId }),
  export_session: z.object({ filename: z.string(), html: z.string() }),
  ...SourceControlResults,
  ...TerminalResults,
  ...SettingResults,
  ...ContextResults,
  ...ExtensionResults,
  ...BrowserResults,
} satisfies Record<CommandType, z.ZodType>
export type ResultOf<T extends CommandType> = z.infer<(typeof Results)[T]>

// ---- The messages on the wire ----------------------------------------------

export const ClientMessage = z.object({
  id: z.number().int().nonnegative(),
  command: Command,
})
export type ClientMessage = z.infer<typeof ClientMessage>

export const HostMessage = z.discriminatedUnion("type", [
  /** The first message on a connection: which run of the Host this is. */
  z.object({ type: z.literal("hello"), epoch: z.string().min(1) }),
  z.object({ type: z.literal("reply"), id: z.number(), result: z.unknown() }),
  z.object({ type: z.literal("failed"), id: z.number(), error: z.string() }),
  z.object({ type: z.literal("event"), event: LoggedEvent }),
  /** Every Session, whenever one opens, changes how it is listed, or goes. */
  z.object({ type: z.literal("sessions"), sessions: z.array(SessionSummary) }),
  /** Every Model Provider, on connecting and whenever an Account changes. */
  z.object({
    type: z.literal("providers"),
    providers: z.array(ModelProvider),
  }),
  /** A Sign-in this Client started moved on a step. */
  z.object({ type: z.literal("sign_in"), signIn: SignIn }),
  ...TerminalMessages,
  ...ExtensionMessages,
  ...BrowserMessages,
])
export type HostMessage = z.infer<typeof HostMessage>

/**
 * The Host's side of one connection, whatever carries it: it receives what
 * the Client sends, and says things back through the `send` it was given.
 */
export type HostConnection = {
  receive(message: ClientMessage): void
  close(): void
}
/** A Host, as a transport reaches it: one HostConnection per Client. */
export type HostEndpoint = {
  connect(send: (message: HostMessage) => void): HostConnection
}
