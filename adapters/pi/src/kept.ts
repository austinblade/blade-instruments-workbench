import type {
  AgentEvent,
  SandboxSite,
  RuntimeAgent,
  RuntimeSession,
  RuntimeSessionTools,
  RuntimeSkill,
} from "@workbench/agent-runtime"

import type { Asides } from "./asides.ts"
import type { Budgeted } from "./context-budget.ts"
import type { Dialogs } from "./questions.ts"
import type { RpcConnection } from "./rpc.ts"
import type { Translation } from "./translate.ts"

/*
 * What the adapter keeps of each Session it runs: its pi child, and what
 * each part of the adapter needs of it (asides.ts, context-budget.ts).
 */

export type Skills = readonly RuntimeSkill[]

export type Kept = RuntimeSession &
  Asides &
  Budgeted & {
    connection: RpcConnection
    /** The Skills its Agent is offered: pi's child has each by `--skill`. */
    skills: Skills
    tools?: RuntimeSessionTools
    calls: Set<AbortController>
    /** The Named Agent it is: pi's child has its flags (launch.ts). */
    agent?: RuntimeAgent
    translation: Translation
    dialogs: Dialogs
    listeners: Set<(event: AgentEvent) => void>
    ended: boolean
    /** The Sites its child was started to reach (adr/0017). */
    reaches: readonly SandboxSite[]
    /** Its child is starting again, to reach what it can now. */
    reaching?: Promise<void>
    prompting: number
    refreshPending: boolean
    refreshing?: Promise<void>
    refreshAcknowledged: boolean
    /** What its last model request read from and wrote to the cache. */
    cache?: { read: number; write: number }
  }
