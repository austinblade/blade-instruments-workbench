import type { ToolCallItem } from "@workbench/host-api"
import { ChevronRightIcon } from "lucide-react"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"

import { captionOf, failedIn } from "./runs"
import { ToolCall } from "./tool-call"

/**
 * A Run of Tool Calls: one folded line that counts them, any failures in
 * vermilion. Open, it lists them, one line each. What is still going shows
 * under it, as a Tool Call of its own.
 */
export function ToolRun({
  calls,
  going,
}: {
  calls: ToolCallItem[]
  going: ToolCallItem[]
}) {
  const failed = failedIn(calls)
  return (
    <div data-item="tool-run">
      <Collapsible className="text-small text-muted-foreground">
        <CollapsibleTrigger className="group/run inline-flex items-center gap-2">
          <ChevronRightIcon className="size-3 transition-transform group-data-[state=open]/run:rotate-90" />
          <span data-run-caption>
            {captionOf(calls)}
            {failed > 0 && (
              <>
                {" · "}
                <span className="text-destructive">{failed} failed</span>
              </>
            )}
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent
          data-run-steps
          className="mt-2 ml-1 flex flex-col border-l pl-4"
        >
          {calls.map((call) => (
            <ToolCall key={call.id} call={call} inRun />
          ))}
        </CollapsibleContent>
      </Collapsible>
      {going.length > 0 && (
        <div
          data-run-going
          className="mt-2 ml-1 flex flex-col gap-2 border-l pl-4"
        >
          {going.map((call) => (
            <ToolCall key={call.id} call={call} />
          ))}
        </div>
      )}
    </div>
  )
}
