import type { ConversationItem } from "@workbench/host-api"
import { ChevronRightIcon } from "lucide-react"
import { useState } from "react"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"

type Thought = Extract<ConversationItem, { kind: "thinking" }>

/**
 * What the Agent thought. Open while it thinks, its words arriving, with a
 * ticker; folded once it goes on, saying how long it took. A person opens
 * or folds it as they like.
 */
export function Thinking({ thought }: { thought: Thought }) {
  const live = thought.endedAt === undefined && !thought.ended
  const [opened, setOpened] = useState<boolean>()
  return (
    <Collapsible
      open={opened ?? live}
      onOpenChange={setOpened}
      className="text-small text-muted-foreground"
    >
      <CollapsibleTrigger className="group/thinking inline-flex items-center gap-2">
        <ChevronRightIcon className="size-3 transition-transform group-data-[state=open]/thinking:rotate-90" />
        <span data-thinking-label>{live ? "Thinking" : tookFor(thought)}</span>
        {live && (
          <span aria-hidden className="ticker">
            <span />
            <span />
            <span />
          </span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent
        data-thinking-body
        className="mt-2 border-l pl-3 whitespace-pre-wrap wrap-anywhere"
      >
        {thought.text}
      </CollapsibleContent>
    </Collapsible>
  )
}

/** How long the Agent thought, as it reads: "Thought for 14s". */
function tookFor({ startedAt, endedAt }: Thought) {
  if (startedAt === undefined || endedAt === undefined)
    return "Thought for a few seconds"
  const seconds = Math.max(1, Math.round((endedAt - startedAt) / 1000))
  return `Thought for ${seconds}s`
}
