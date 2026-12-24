import type { Conversation } from "@workbench/host-api"

import { ContextMeter } from "./context-meter"
import { readContext } from "./context-reading"

/**
 * What the Session has used, below the Composer: how full its context is,
 * as the context meter reads it, and what it has cost. What the Agent
 * hasn't reported isn't shown, never as zero.
 */
export function UsageReadout({
  sessionId,
  conversation,
}: {
  sessionId: string
  conversation: Conversation
}) {
  const { cost } = conversation.usage
  const context = readContext(conversation)
  if (!context && cost === undefined) return <span />
  return (
    <p
      data-usage
      className="flex items-center gap-3 px-1 text-xs text-muted-foreground tabular-nums"
    >
      <ContextMeter sessionId={sessionId} conversation={conversation} />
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
