// The sandbox context's public interface: the Process Runner port, the one
// way the Host starts a process (adr/0008). Sandbox Policies, Approvals
// and Audit Trails arrive with processes-nono (docs/plan.md, Phase 5).
export type * from "./application/ports/index.ts"
