import { works } from "@/modules/sessions"

import { costText, tokensText, usageOf, type Delegation } from "./delegations"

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
  const { tokens, cost } = usageOf(subagents)
  return (
    <div
      data-subagent-totals
      className="flex shrink-0 items-center gap-2 border-b bg-paper-well px-3 py-2 text-small whitespace-nowrap"
    >
      <span data-total="count">
        <span className="font-medium">{subagents.length}</span>{" "}
        <span className="text-muted-foreground">
          {subagents.length === 1 ? "Subagent" : "Subagents"}
        </span>
      </span>
      <span className="min-w-0 truncate text-muted-foreground">
        {working === 0 && needMe === 0 ? (
          "· all settled"
        ) : (
          <>
            {working > 0 && `· ${working} working `}
            {needMe > 0 && (
              <span className="text-vermilion">
                · {needMe} {needMe === 1 ? "needs" : "need"} you
              </span>
            )}
          </>
        )}
      </span>
      <span className="flex-1" />
      {tokens !== undefined && (
        <span data-total="tokens" className="font-mono text-muted-foreground">
          {tokensText(tokens)} tokens
        </span>
      )}
      {tokens !== undefined && cost !== undefined && (
        <span className="text-muted-foreground">·</span>
      )}
      {cost !== undefined && (
        <span data-total="cost" className="font-mono">
          {costText(cost)}
        </span>
      )}
    </div>
  )
}
