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
  for (const delegation of by.values())
    delegation.subagents.sort(
      (a, b) =>
        (a.subagent.order ?? a.subagent.at) -
        (b.subagent.order ?? b.subagent.at)
    )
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

/** Many tokens, as a row has room for: 950, 38k, 1.2M. */
export function tokensText(tokens: number) {
  if (tokens < 1000) return `${tokens}`
  const thousands = Math.round(tokens / 1000)
  if (thousands < 1000) return `${thousands}k`
  return `${Number((tokens / 1_000_000).toFixed(1))}M`
}

/** A cost in US dollars, to the cent; under a cent, never "$0.00". */
export const costText = (cost: number) =>
  cost > 0 && cost < 0.005 ? "<$0.01" : `$${cost.toFixed(2)}`

/**
 * What Subagents have used, summed: their tokens and cost, each from those
 * whose Agent has said, and absent if none has; and how many haven't said
 * at all. Unknown is never zero.
 */
export function usageOf(subagents: readonly SessionSummary[]) {
  const sum = (part: "tokens" | "cost") => {
    const known = subagents.flatMap((s) => {
      const value = s.usage?.[part]
      return value === undefined ? [] : [value]
    })
    return known.length > 0 ? known.reduce((a, b) => a + b, 0) : undefined
  }
  const unknown = subagents.filter(
    (s) => s.usage?.tokens === undefined && s.usage?.cost === undefined
  ).length
  return { tokens: sum("tokens"), cost: sum("cost"), unknown }
}

/** "1 needs you", "2 need you". */
export const needYou = (count: number) =>
  `${count} ${count === 1 ? "needs" : "need"} you`

/**
 * How far a Delegation has got, in words, from its Subagents' Sessions
 * (undefined for one deleted): "1 of 2 reported · 1 deleted · 1 needs you".
 */
export function delegationProgress(
  subagents: readonly (SessionSummary | undefined)[]
) {
  const kept = subagents.filter((s) => s !== undefined)
  const deleted = subagents.length - kept.length
  const reported = kept.filter((s) => s.subagent?.report).length
  const needMe = kept.filter((s) => s.status === "blocked").length
  const parts = [
    kept.length === 0
      ? undefined
      : reported === kept.length
        ? `${reported} reported`
        : `${reported} of ${kept.length} reported`,
    deleted > 0 ? `${deleted} deleted` : undefined,
    needMe > 0 ? needYou(needMe) : undefined,
  ]
  return parts.filter(Boolean).join(" · ")
}
