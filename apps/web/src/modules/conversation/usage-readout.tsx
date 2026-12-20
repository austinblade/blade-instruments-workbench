import type { Usage } from "@workbench/host-api"

import { cn } from "@/lib/utils"

/** How full the context is before the readout warns, in percent. */
const WARN_AT = 80

/**
 * What the Session has used, below the Composer: how full its context is,
 * and what it has cost. What the Agent hasn't reported isn't shown, never
 * as zero.
 */
export function UsageReadout({ usage }: { usage: Usage }) {
  const { context, cost } = usage
  if (context === undefined && cost === undefined) return null
  return (
    <p
      data-usage
      className="flex justify-end gap-2 pt-2 font-mono text-code text-graphite"
    >
      {context !== undefined && (
        <span
          data-context
          data-warning={context >= WARN_AT ? "" : undefined}
          title="How full the context is"
          className={cn(context >= WARN_AT && "text-vermilion")}
        >
          {Math.round(context)}%
        </span>
      )}
      {cost !== undefined && (
        <span data-cost title="What the Session has cost">
          ${cost.toFixed(2)}
        </span>
      )}
    </p>
  )
}
