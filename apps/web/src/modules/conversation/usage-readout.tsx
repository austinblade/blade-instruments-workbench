import type { Usage } from "@workbench/host-api"

import { cn } from "@/lib/utils"

/** How full the context is before the readout warns, in percent. */
const WARN_AT = 80

/**
 * What the Session has used, below the Composer: how full its context is,
 * and what it has cost. What the Agent hasn't reported isn't shown, never
 * as zero. A context nearly full says so in words, in straw for caution.
 */
export function UsageReadout({ usage }: { usage: Usage }) {
  const { context, cost } = usage
  if (context === undefined && cost === undefined) return <span />
  const warning = context !== undefined && context >= WARN_AT
  return (
    <p
      data-usage
      className="flex gap-2 px-1 text-xs text-muted-foreground tabular-nums"
    >
      {context !== undefined && (
        <span className={cn(warning && "text-straw")}>
          <span className="sr-only">Context </span>
          <span
            data-context
            data-warning={warning ? "" : undefined}
            title="How full the context is"
          >
            {Math.round(context)}%
          </span>
          {warning && " · nearly full"}
        </span>
      )}
      {cost !== undefined && (
        <span>
          <span className="sr-only">Cost </span>
          <span data-cost title="What the Session has cost">
            ${cost.toFixed(2)}
          </span>
        </span>
      )}
    </p>
  )
}
