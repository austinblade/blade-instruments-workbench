// What the sessions context is built from: its ports, each named for the
// need, and what fills them when absent.
import type {
  AgentCatalog,
  Agents,
  AttachmentStore,
  Clock,
  ContextStore,
  DefaultModelStore,
  FolderCatalog,
  NamingStore,
  SandboxCatalog,
  SessionStore,
  SkillCatalog,
  SubagentWorktrees,
  SuggestingStore,
  ToolCatalog,
  WorktreeCatalog,
  WorktreeNames,
} from "./ports/index.ts"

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
  /** Whether each Session's Agent is sandboxed; unsaid if absent. */
  sandboxes?: SandboxCatalog
  /** Release capabilities tied to a deleted Session. */
  onDrop?(id: string): void
  /** This run of the Host: every Sequence it numbers is within it. */
  epoch: string
  /** How many of each Session's latest Events are kept for replay. */
  replayWindow?: number
}
