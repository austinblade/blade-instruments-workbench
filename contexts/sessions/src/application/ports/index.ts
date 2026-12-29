// What the use cases need from outside, named for the need, not for what
// satisfies it.
import type {
  AgentRuntime,
  RuntimeSessionTools,
} from "@workbench/agent-runtime"
import type {
  Attachment,
  Event,
  ModelBudget,
  ModelChoice,
  NamedAgent,
  NewAttachment,
  SessionSandbox,
  Skill,
} from "@workbench/host-api"

/**
 * What runs the Agents: the Agent Runtime port, whose shape this context
 * sets as its customer (CONTEXT-MAP.md). apps/host chooses the Adapter.
 */
export type Agents = AgentRuntime

/** The Host's clock: the time now, in ms since the epoch, and a timer. */
export type Clock = {
  now(): number
  /** Call `call` in `ms` milliseconds; the function returned cancels it. */
  after(ms: number, call: () => void): () => void
}

/** Where the Default Model is kept between runs of the Host. */
export type DefaultModelStore = {
  read(): ModelChoice | null
  save(model: ModelChoice): void
}

/**
 * Where Suggest a next Prompt is kept between runs of the Host: whether a
 * Run that settles asks its Agent for a Suggested Prompt.
 */
export type SuggestingStore = {
  read(): boolean
  save(on: boolean): void
}

/**
 * Where Name Sessions automatically is kept between runs of the Host:
 * whether a Session whose Run settles is given a Title.
 */
export type NamingStore = {
  read(): boolean
  save(on: boolean): void
}

/**
 * The Context Budget a person chose (adr/0016): the Host's, in tokens,
 * absent for the default; each Model's own; and whether new Sessions
 * compact automatically.
 */
export type ContextChoices = {
  budget?: number
  models: ModelBudget[]
  compactsAutomatically: boolean
}

/** Where the Context Budget is kept between runs of the Host. */
export type ContextStore = {
  read(): ContextChoices
  save(choices: ContextChoices): void
}

/**
 * Where each Session's Events are kept, so Sessions outlive the Host
 * (adr/0010). Every Event is appended as it is recorded; a new Host loads
 * them all and folds them back into its Sessions.
 */
export type SessionStore = {
  /** Every Session kept, each with its Events in the order recorded. */
  load(): { id: string; events: Event[] }[]
  append(sessionId: string, event: Event): void
  /** Forget a Session's Events, when it is deleted. */
  remove(sessionId: string): void
}

/**
 * Where the Attachments a Session's Prompts carry are kept, so a Prompt
 * waiting, or a Session resumed after a restart, still has them.
 */
export type AttachmentStore = {
  /** Keep `attachment`'s content: it is known by the id it is given. */
  keep(sessionId: string, attachment: NewAttachment): Attachment
  /** An Attachment's content, base64. Throws if it isn't kept. */
  read(sessionId: string, attachmentId: string): string
  /** Forget every Attachment of a Session, when it is deleted. */
  remove(sessionId: string): void
}

/** A Skill a Session offers, and where its SKILL.md is. */
export type SessionSkill = Skill & { readonly path: string }

/** Which Skills a Session offers, by where it works. */
export type SkillCatalog = {
  /** The Skills a Session in `project`, an absolute path, offers now. */
  forProject(project: string): Promise<readonly SessionSkill[]>
}

/** A Named Agent a Session offers, its AGENT.md, and its instructions. */
export type SessionAgent = NamedAgent & {
  readonly path: string
  readonly instructions: string
}

/** Which Named Agents a Session can be, by where it works. */
export type AgentCatalog = {
  /** The Named Agents a Session in `project`, an absolute path, offers now. */
  forProject(project: string): Promise<readonly SessionAgent[]>
}

/** Which Agent Tools a Session receives when it opens in `project`. */
export type ToolCatalog = {
  forProject(
    project: string,
    enabledIds?: readonly string[]
  ): Promise<RuntimeSessionTools & { enabledIds: string[] }>
}

/** Where a Worktree's Sessions are listed: its repository, and its branch. */
export type SessionWorktree = { repository: string; branch: string }

/** A folder's one name on the Host, however it was reached. */
/**
 * Whether a Session's Agent is sandboxed, and to what (adr/0017): the
 * Host decided at start. Listed with each Session.
 */
export type SandboxCatalog = {
  /** How the Agent of Session `sessionId`, in `folder`, is sandboxed. */
  of(folder: string, sessionId: string): SessionSandbox | undefined
}

export type FolderCatalog = {
  /** `folder` with its symlinks followed. */
  real(folder: string): Promise<string>
}

/** Whether a Session's folder is a Worktree, and of which repository. */
export type WorktreeCatalog = {
  /** `folder`'s repository and branch, or null if it isn't a Worktree. */
  of(folder: string): Promise<SessionWorktree | null>
}

/** Naming a Worktree after the work in it. */
export type WorktreeNames = {
  /**
   * Name the Worktree at `folder` for the work called `name`: its branch
   * from now on, or null if it keeps the one it has.
   */
  name(folder: string, name: string): Promise<string | null>
}

/** A Worktree made for a Subagent: its folder, and its branch. */
export type SubagentWorktree = { path: string; branch: string }

/**
 * Where a Subagent that changes files works: a Worktree of its own,
 * branched from the folder of the Session that delegated, and merged back
 * into that folder only when asked.
 */
export type SubagentWorktrees = {
  /**
   * A new Worktree for the Named Agent `name`, branched from `folder`'s
   * branch; null if `folder` isn't in a git repository.
   */
  open(folder: string, name: string): Promise<SubagentWorktree | null>
  /**
   * Commit what changed in the Worktree at `path` with `message`, merge
   * it into `into`'s branch, and remove the Worktree; or say why it can't.
   * A `warning` says the merge happened but the Worktree is still there.
   */
  merge(
    path: string,
    into: string,
    message: string
  ): Promise<
    | { ok: true; merged: boolean; warning?: string }
    | { ok: false; error: string }
  >
}
