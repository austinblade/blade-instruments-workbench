import type { Event } from "@workbench/host-api"

/*
 * The Agent Runtime port (adr/0003), shaped by what the sessions context
 * needs and written in the workbench's words: no runtime's own names cross
 * it. An Adapter implements it; the Contract Suite says what that means.
 */

/** What an Agent does while it works a Prompt: the Events it causes. */
export type AgentEvent = Exclude<Event, { type: "opened" | "prompted" }>

/** A Session as the Agent Runtime keeps it. */
export type RuntimeSession = {
  readonly id: string
  /** The folder its Agent works in, as an absolute path. */
  readonly directory: string
}

/** Which optional operations this Agent Runtime supports. */
export type Capabilities = {
  /** Prompting while a Run is going, read at the Agent's next chance. */
  readonly steer: boolean
}

export type Unsubscribe = () => void

export interface AgentRuntime {
  readonly capabilities: Capabilities
  /** Open a Session whose Agent works in `directory`. */
  open(directory: string): Promise<RuntimeSession>
  /**
   * Ask a Session's Agent something. Resolves once the Agent has taken it
   * up, not when it settles: what it does arrives as Events.
   */
  prompt(sessionId: string, text: string): Promise<void>
  /** Stop a Session's Run, if one is going. It settles. */
  stop(sessionId: string): Promise<void>
  /** Follow a Session's Events from now on. */
  events(sessionId: string, listener: (event: AgentEvent) => void): Unsubscribe
  /** Every Session this Agent Runtime keeps. */
  list(): Promise<RuntimeSession[]>
}
