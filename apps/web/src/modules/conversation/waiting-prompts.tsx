import type { WaitingPrompt } from "@workbench/host-api"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useHost } from "@/modules/connection"

const WHEN = {
  steer: "After this tool call",
  queue: "When the Run settles",
} as const

/**
 * The Prompts waiting while the Agent works, above the Composer: each says
 * how it waits, and can be removed until it is delivered.
 */
export function WaitingPrompts({
  sessionId,
  waiting,
}: {
  sessionId: string
  waiting: WaitingPrompt[]
}) {
  const host = useHost()
  if (waiting.length === 0) return null
  return (
    <ul aria-label="Waiting Prompts" className="border border-b-0">
      {waiting.map((prompt) => (
        <li
          key={prompt.id}
          data-waiting={prompt.waiting}
          data-text={prompt.text}
          className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-3 border-b py-1 pr-1 pl-4 text-small"
        >
          <span
            className={cn(
              "w-12 font-pixel text-pixel-label uppercase",
              prompt.waiting === "steer"
                ? "text-straw"
                : "text-muted-foreground"
            )}
          >
            {prompt.waiting === "steer" ? "Steer" : "Queue"}
          </span>
          <span className="min-w-0 truncate">
            {prompt.reports ? "Your Subagents' Reports" : prompt.text}
          </span>
          <span className="hidden text-muted-foreground sm:block">
            {WHEN[prompt.waiting]}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={
              prompt.reports
                ? "Remove your Subagents' Reports"
                : `Remove "${prompt.text}"`
            }
            title="Remove"
            onClick={() =>
              void host.removePrompt(sessionId, prompt.id).catch(() => {})
            }
          >
            <XIcon />
          </Button>
        </li>
      ))}
    </ul>
  )
}
