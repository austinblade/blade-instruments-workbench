// What the use cases need from outside, named for the need, not for what
// satisfies it.
import type { AgentRuntime } from "@workbench/agent-runtime"

/**
 * What keeps the Accounts and signs in: the Agent Runtime port's Accounts
 * half, whose shape this context sets as its customer (CONTEXT-MAP.md).
 * apps/host passes the Adapter it chose.
 */
export type ModelProviders = Pick<
  AgentRuntime,
  "providers" | "signIn" | "signOut"
>
