// What the use cases need from outside, named for the need, not for what
// satisfies it.
import type { AgentRuntime } from "@workbench/agent-runtime"

/**
 * What runs the Agents: the Agent Runtime port, whose shape this context
 * sets as its customer (CONTEXT-MAP.md). apps/host chooses the Adapter.
 */
export type Agents = AgentRuntime
