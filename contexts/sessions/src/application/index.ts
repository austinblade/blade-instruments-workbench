// The use cases. Each takes its ports as arguments, so a test passes fakes
// and apps/host passes adapters.
export {
  AgentIsWorking,
  UnknownSession,
  createSessions,
  type Attachment,
  type Follower,
  type Sessions,
  type SessionsOptions,
} from "./sessions.ts"
export type { Agents } from "./ports/index.ts"
