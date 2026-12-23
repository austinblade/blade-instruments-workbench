import type {
  Partial,
  SessionSummary,
  SubagentSummary,
} from "@workbench/host-api"

import { subagentsBySession, type SubagentSession } from "@/modules/sessions"

/*
 * A Session's Subagents, worked out from the Session list alone: no React,
 * so it is tested on its own (delegations.test.ts). The Rail has its own,
 * in sessions/rail-list.ts.
 */

/** A Delegation, as the Canvas lists it: its Subagents, in order. */
export type Delegation = {
  id: string
  at: number
  subagents: SubagentSession[]
}

/** The Delegations of the Session `sessionId`, the first first. */
export function delegationsOf(
  sessions: readonly SessionSummary[],
  sessionId: string
): Delegation[] {
  const by = new Map<string, Delegation>()
  for (const session of subagentsBySession(sessions).get(sessionId) ?? []) {
    const { delegationId, at } = session.subagent
    const delegation = by.get(delegationId) ?? {
      id: delegationId,
      at,
      subagents: [],
    }
    delegation.at = Math.min(delegation.at, at)
    delegation.subagents.push(session)
    by.set(delegationId, delegation)
  }
  return [...by.values()].sort((a, b) => a.at - b.at)
}

/** How long a Subagent has run: until its Report, or until `now`. */
export function ranFor(subagent: SubagentSummary, now: number) {
  const seconds = Math.max(
    0,
    Math.floor(((subagent.report?.at ?? now) - subagent.at) / 1000)
  )
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

const PARTIAL: Record<Partial, string> = {
  stopped: "stopped",
  out_of_time: "out of time",
  interrupted: "interrupted",
}

/** Why a Report is partial, in words: "partial · out of time". */
export const partialText = (partial: Partial) => `partial · ${PARTIAL[partial]}`
