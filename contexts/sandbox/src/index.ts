// The sandbox context's public interface: the Process Runner port, the one
// way the Host starts a process (adr/0008), and the Sandbox Policy
// "Project" for an Agent (adr/0017). Approvals and Audit Trails come later
// (docs/plan.md, Phase 5).
export type * from "./application/ports/index.ts"
export {
  EVERY_AGENT_REACHES,
  INSTRUCTION_FILES,
  projectPolicy,
  type ProjectFacts,
  type ProjectPolicy,
} from "./domain/project-policy.ts"
export {
  toolCacheEnv,
  toolCaches,
  type Platform,
  type ToolCachesOf,
} from "./domain/tool-caches.ts"
