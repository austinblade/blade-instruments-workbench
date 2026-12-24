import type { Conversation } from "@workbench/host-api"

/*
 * How full a Session's context reads, below the Composer (adr/0014): its
 * share of the Context Budget, or of its Model's window if it won't
 * compact; a warning from 85% of either. While its Agent compacts, it says
 * so, and just after, it reads "Compacted" with an estimate until the
 * Agent says what the context holds. Unknown usage reads as nothing.
 */

/** The share of the budget, in percent, from which the meter warns. */
export const WARN_AT = 85

export type ContextReading =
  | { kind: "compacting"; percent?: number }
  | { kind: "compacted"; estimate?: number; percent?: number }
  | {
      kind: "used"
      tokens: number
      /** What it is measured against: the budget, or the window. */
      of?: number
      percent?: number
      warning: boolean
      wontCompact: boolean
    }

/** The share of `of` that `tokens` is, in whole percent. */
const share = (tokens: number | undefined, of: number | undefined) =>
  tokens === undefined || !of ? undefined : Math.round((tokens / of) * 100)

export function readContext({
  usage,
  compaction,
  compactsAutomatically,
}: Pick<Conversation, "usage" | "compaction" | "compactsAutomatically">):
  ContextReading | undefined {
  const wontCompact = compactsAutomatically === false
  const of = wontCompact ? usage.window : (usage.budget ?? usage.window)
  if (compaction?.state === "compacting")
    return { kind: "compacting", percent: share(usage.contextTokens, of) }
  if (compaction?.state === "compacted")
    return {
      kind: "compacted",
      estimate: compaction.after,
      percent: share(compaction.after, of),
    }
  const tokens = usage.contextTokens
  if (tokens === undefined) return undefined
  const percent = share(tokens, of)
  return {
    kind: "used",
    tokens,
    of,
    percent,
    wontCompact,
    warning: wontCompact || (percent ?? 0) >= WARN_AT,
  }
}

/** What the meter reads: "38%", "56% · won't compact", "Compacting…". */
export function readingText(
  reading: ContextReading,
  tokens: (n: number) => string
) {
  if (reading.kind === "compacting") return "Compacting…"
  if (reading.kind === "compacted") return "Compacted"
  const used =
    reading.percent === undefined
      ? tokens(reading.tokens)
      : `${reading.percent}%`
  return reading.wontCompact ? `${used} · won't compact` : used
}

/** Whether there is a context to compact now: there is one, not compacting. */
export function compactable(
  conversation: Parameters<typeof readContext>[0] | undefined
) {
  const reading = conversation && readContext(conversation)
  return reading !== undefined && reading.kind !== "compacting"
}
