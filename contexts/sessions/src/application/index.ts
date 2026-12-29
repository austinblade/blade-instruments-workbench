// The use cases. Each takes its ports as arguments, so a test passes fakes
// and apps/host passes adapters.
export {
  CannotResume,
  Compacting,
  EmptyPrompt,
  NoSuchAgent,
  NotWaiting,
  OverWindow,
  TooLarge,
  UnknownSession,
} from "./errors.ts"
export {
  createSessions,
  type Hold,
  type Follower,
  type Sessions,
  type SessionsOptions,
} from "./sessions.ts"
export { AlreadyAnswered } from "./questions.ts"
export type {
  AgentCatalog,
  Agents,
  AttachmentStore,
  Clock,
  ContextChoices,
  ContextStore,
  DefaultModelStore,
  SessionAgent,
  SessionSkill,
  SessionStore,
  SkillCatalog,
  SuggestingStore,
  NamingStore,
  SessionWorktree,
  FolderCatalog,
  SandboxCatalog,
  WorktreeCatalog,
  WorktreeNames,
} from "./ports/index.ts"
