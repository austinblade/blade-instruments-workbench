import type { Conversation, ConversationItem } from "@workbench/host-api"
import { useLayoutEffect, useRef } from "react"

import { Marker, MarkerContent } from "@/components/ui/marker"
import { cn } from "@/lib/utils"

/**
 * A Session's Conversation as it reads: my Prompts on the right, in a box;
 * the Agent's Messages as plain text; its Tool Calls as they run. A caret
 * while the Agent is working, and a quiet mark once the Run settles.
 */
export function Transcript({ conversation }: { conversation: Conversation }) {
  const end = useFollowing(conversation)
  const working = conversation.status === "working"
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ol
        aria-label="Conversation"
        className="mx-auto flex w-full max-w-column flex-col gap-6 px-6 py-8"
      >
        {conversation.items.map((item, i) => (
          <Item key={i} item={item} />
        ))}
        {working && (
          <li aria-label="The Agent is working">
            <span
              data-caret
              aria-hidden
              className="block h-4 w-2 animate-pulse bg-ink"
            />
          </li>
        )}
        {!working && conversation.items.length > 0 && (
          <li>
            <Marker variant="separator" data-settled className="text-faint">
              <MarkerContent>Run settled</MarkerContent>
            </Marker>
          </li>
        )}
      </ol>
      <div ref={end} />
    </div>
  )
}

function Item({ item }: { item: ConversationItem }) {
  switch (item.kind) {
    case "prompt":
      return (
        <li
          data-item="prompt"
          className="ml-12 self-end border bg-paper-well px-4 py-3 whitespace-pre-wrap"
        >
          {item.text}
        </li>
      )
    case "message":
      return (
        <li data-item="message" className="whitespace-pre-wrap">
          {item.text}
        </li>
      )
    case "tool_call":
      return (
        <li
          data-item="tool-call"
          data-state={item.state}
          className={cn(
            "border font-mono text-code",
            item.state === "failed" && "border-destructive"
          )}
        >
          <div className="flex gap-2 px-3 py-2">
            <span className="font-medium">{item.name}</span>
            <span className="min-w-0 truncate text-muted-foreground">
              {item.target}
            </span>
          </div>
          {item.output && (
            <pre className="border-t px-3 py-2 whitespace-pre-wrap text-muted-foreground">
              {item.output}
            </pre>
          )}
        </li>
      )
  }
}

/** Keeps the newest of the Conversation in view while it grows. */
function useFollowing(conversation: Conversation) {
  const end = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    end.current?.scrollIntoView({ block: "end" })
  }, [conversation])
  return end
}
