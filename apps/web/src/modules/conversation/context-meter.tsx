import type { Conversation, Usage } from "@workbench/host-api"
import type { CSSProperties } from "react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { useHost } from "@/modules/connection"
import { useOpenSettings } from "@/modules/settings"
import { tokensText } from "@/modules/subagents"

import {
  readContext,
  readingText,
  type ContextReading,
} from "./context-reading"

/*
 * The context meter, below the Composer (adr/0014): a bar that fills
 * toward the Context Budget and its share in percent, straw from 85%. It
 * packs while the Agent compacts (app.css, the Clamp). Open, it says the
 * tokens against the budget, the window, what came from the cache and how
 * many times it compacted; and it can compact now, or stop compacting.
 */

const SEGMENTS = 12

export function ContextMeter({
  sessionId,
  conversation,
}: {
  sessionId: string
  conversation: Conversation
}) {
  const reading = readContext(conversation)
  if (!reading) return null
  const warning = reading.kind === "used" && reading.warning
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="How full the context is"
          className={cn(
            "flex items-center gap-2 hover:text-foreground",
            (warning || reading.kind === "compacting") && "text-straw"
          )}
        >
          <span className="sr-only">Context </span>
          <Bar reading={reading} />
          <span data-context data-warning={warning ? "" : undefined}>
            {readingText(reading, tokensText)}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        data-context-meter
        align="end"
        side="top"
        className="w-72 font-sans"
      >
        <Readout
          sessionId={sessionId}
          conversation={conversation}
          reading={reading}
        />
      </PopoverContent>
    </Popover>
  )
}

/** The bar: its fill, in segments, as full as the reading. */
function Bar({ reading }: { reading: ContextReading }) {
  const percent = Math.min(100, reading.percent ?? 0)
  return (
    <span
      aria-hidden
      data-state={reading.kind}
      className="context-bar relative h-1 w-12 overflow-hidden bg-rule"
      style={{ "--context-fill": `${percent}%` } as CSSProperties}
    >
      <span className="context-bar-fill absolute inset-y-0 left-0 flex">
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <i key={i} className="min-w-px flex-1 bg-current" />
        ))}
      </span>
    </span>
  )
}

function Readout({
  sessionId,
  conversation,
  reading,
}: {
  sessionId: string
  conversation: Conversation
  reading: ContextReading
}) {
  const host = useHost()
  const openSettings = useOpenSettings()
  const { usage, compactions = 0 } = conversation
  const automatic = conversation.compactsAutomatically !== false
  const tokens = tokensOf(reading, usage)
  const of = automatic ? usage.budget : usage.window
  const cached =
    usage.cacheRead !== undefined && usage.contextTokens
      ? Math.round((usage.cacheRead / usage.contextTokens) * 100)
      : undefined
  return (
    <div className="flex flex-col gap-3">
      <p className="font-mono text-body tabular-nums">
        <span data-context-tokens>{tokens}</span>
        {of !== undefined && (
          <span className="text-muted-foreground"> / {tokensText(of)}</span>
        )}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-muted-foreground">
        <dt>Budget</dt>
        <dd className="text-right font-mono">{budgetText(automatic, usage)}</dd>
        <dt>Window</dt>
        <dd className="text-right font-mono">
          {usage.window !== undefined ? tokensText(usage.window) : "—"}
        </dd>
        <dt>From the cache</dt>
        <dd className="text-right font-mono">
          {cached !== undefined ? `${cached}%` : "—"}
        </dd>
        <dt>Compacted</dt>
        <dd className="text-right font-mono">
          {compactions === 1 ? "once" : `${compactions}×`}
        </dd>
      </dl>
      <div className="flex items-center justify-between gap-2 border-t pt-3">
        <span id={`compacts-automatically-${sessionId}`}>
          Compact automatically
        </span>
        <Switch
          aria-labelledby={`compacts-automatically-${sessionId}`}
          checked={automatic}
          onCheckedChange={(on) =>
            void host.compactAutomatically(on, sessionId)
          }
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 text-muted-foreground"
          onClick={() => openSettings("context")}
        >
          Settings
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-compact-now
          disabled={reading.kind === "compacting"}
          title={
            conversation.status === "working"
              ? "Compacts once the Agent's current turn ends"
              : "Compact the context now"
          }
          onClick={() => void host.compact(sessionId)}
        >
          Compact now
        </Button>
      </div>
    </div>
  )
}

/** The tokens the context holds, as far as is known: "~34k" estimated. */
function tokensOf(reading: ContextReading, usage: Usage) {
  if (reading.kind === "used") return tokensText(reading.tokens)
  if (reading.kind === "compacted" && reading.estimate !== undefined)
    return `~${tokensText(reading.estimate)}`
  return usage.contextTokens !== undefined
    ? tokensText(usage.contextTokens)
    : "—"
}

/** Where it compacts: "compacts at 400k", or that it won't. */
function budgetText(automatic: boolean, usage: Usage) {
  if (!automatic) return "won't compact"
  return usage.budget !== undefined
    ? `compacts at ${tokensText(usage.budget)}`
    : "—"
}
