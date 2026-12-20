// What the use cases need from outside, named for the need, not for what
// satisfies it.
import type { AgentRuntime } from "@workbench/agent-runtime"
import type { Event, ModelChoice } from "@workbench/host-api"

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
