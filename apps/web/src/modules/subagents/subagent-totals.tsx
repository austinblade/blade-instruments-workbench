import { works } from "@/modules/sessions"

import {
  costText,
  needYou,
  tokensText,
  usageOf,
  type Delegation,
} from "./delegations"

/**
 * The top of the Subagents View: how many Subagents the open Session has,
 * across its Delegations, how many work and need me, and what they have
 * used together. Only the Subagents': the Session's own Usage is under
 * its Composer.
 */
export function SubagentTotals({
  delegations,
}: {
  delegations: readonly Delegation[]
}) {
  const subagents = delegations.flatMap((d) => d.subagents)
  if (subagents.length === 0) return null
  const needMe = subagents.filter((s) => s.status === "blocked").length
  const working = subagents.filter(works).length - needMe
  const { tokens, cost, unknown } = usageOf(subagents)
  return (
    <div
      data-subagent-totals
      className="flex shrink-0 items-center gap-2 border-b bg-paper-well px-3 py-2 text-small whitespace-nowrap"
    >
      <span data-total="count" className="shrink-0">
        <span className="font-medium">{subagents.length}</span>{" "}
        <span className="text-muted-foreground">
          {subagents.length === 1 ? "Subagent" : "Subagents"}
        </span>
      </span>
      <span aria-live="polite" className="flex shrink-0 gap-1">
        {working === 0 && needMe === 0 ? (
          <span className="text-muted-foreground">· all settled</span>
        ) : (
          <>
            {working > 0 && (
              <span className="text-muted-foreground">· {working} working</span>
            )}
            {needMe > 0 && (
              <span className="text-vermilion">· {needYou(needMe)}</span>
            )}
          </>
        )}
      </span>
      <span className="min-w-0 flex-1" />
      <Used tokens={tokens} cost={cost} unknown={unknown} />
    </div>
  )
}

/**
 * What they used together: tokens from `sm:` up, the cost always, and how
 * many haven't said, so a part is never read as the whole.
 */
function Used({
  tokens,
  cost,
  unknown,
}: {
  tokens: number | undefined
  cost: number | undefined
  unknown: number
}) {
  if (tokens === undefined && cost === undefined) return null
  return (
    <span className="flex min-w-0 items-center gap-1 truncate text-muted-foreground">
      {tokens !== undefined && (
        <span data-total="tokens" className="hidden font-mono sm:inline">
          {tokensText(tokens)} tokens
        </span>
      )}
      {tokens !== undefined && cost !== undefined && (
        <span className="hidden sm:inline">·</span>
      )}
      {cost !== undefined && (
        <span data-total="cost" className="font-mono text-ink">
          {costText(cost)}
        </span>
      )}
      {unknown > 0 && (
        <span data-total="unknown" title="Their Agents haven't said yet">
          · {unknown} unknown
        </span>
      )}
    </span>
  )
}
