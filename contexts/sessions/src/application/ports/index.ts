// What the use cases need from outside, named for the need, not for what
// satisfies it.
import type { AgentRuntime } from "@workbench/agent-runtime"
import type { ModelChoice } from "@workbench/host-api"

/**
 * What runs the Agents: the Agent Runtime port, whose shape this context
 * sets as its customer (CONTEXT-MAP.md). apps/host chooses the Adapter.
 */
export type Agents = AgentRuntime

/** Where the Default Model is kept between runs of the Host. */
export type DefaultModelStore = {
  read(): ModelChoice | null
  save(model: ModelChoice): void
}
