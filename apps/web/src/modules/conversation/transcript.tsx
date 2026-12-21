import type { Conversation, ConversationItem } from "@workbench/host-api"
import { ArrowDownIcon } from "lucide-react"

import { Marker, MarkerContent } from "@/components/ui/marker"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { cn } from "@/lib/utils"

import { CopyButton } from "./copy"
import { Markdown } from "./markdown"
import { Thinking } from "./thinking"

/**
 * A Session's Conversation as it reads: my Prompts on the right, in a box,
 * as I typed them; the Agent's thinking, then its Messages as markdown;
 * its Tool Calls as they run. A caret while the Agent is working, and a
 * quiet mark once the Run settles, or where a person stopped it, or where
 * a restart of the Host cut it off. A Question the Agent asked stays, with
 * its answer. It follows the newest, unless I scroll up to read back.
 */
export function Transcript({ conversation }: { conversation: Conversation }) {
  const working = conversation.status === "working"
  const going = conversation.status !== "idle"
  const { items } = conversation
  const last = items.at(-1)?.kind
  const stopped = last === "stopped" || last === "interrupted"
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="flex-1">
        <MessageScrollerViewport className="p-0">
          <MessageScrollerContent
            aria-label="Conversation"
            className="mx-auto w-full max-w-column px-6 py-8"
          >
            {items.map((item, i) => (
              <MessageScrollerItem key={i}>
                <Item item={item} writing={working && i === items.length - 1} />
              </MessageScrollerItem>
            ))}
            {working && (
              <MessageScrollerItem aria-label="The Agent is working">
                <span
                  data-caret
                  aria-hidden
                  className="block h-4 w-2 animate-pulse bg-ink"
                />
              </MessageScrollerItem>
            )}
            {!going && !stopped && items.length > 0 && (
              <MessageScrollerItem>
                <Marker variant="separator" data-settled className="text-faint">
                  <MarkerContent>Run settled</MarkerContent>
                </Marker>
              </MessageScrollerItem>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton data-latest variant="outline" size="sm">
          <ArrowDownIcon />
          Latest
        </MessageScrollerButton>
      </MessageScroller>
    </MessageScrollerProvider>
  )
}

/** What a Question closed with no answer says, by why. */
const UNANSWERED = {
  dismissed: "Dismissed",
  timed_out: "No answer in time",
  ended: "No answer",
} as const

/** A mark across the Transcript, where a Run ended early. */
function Mark({ kind, text }: { kind: string; text: string }) {
  return (
    <div data-item={kind}>
      <Marker variant="separator" className="text-faint">
        <MarkerContent>{text}</MarkerContent>
      </Marker>
    </div>
  )
}

function Item({
  item,
  writing,
}: {
  item: ConversationItem
  /** Whether the Agent is writing it still. */
  writing: boolean
}) {
  switch (item.kind) {
    case "prompt":
      return <Prompt text={item.text} steered={item.steered} />
    case "stopped":
      return <Mark kind="stopped" text="Stopped" />
    case "interrupted":
      return <Mark kind="interrupted" text="Interrupted" />
    case "question":
      return (
        <div
          data-item="question"
          className="flex flex-wrap items-baseline gap-2 border-l pl-3 text-small text-muted-foreground"
        >
          <span className="font-pixel text-pixel-label uppercase">Asked</span>
          <span>{item.title}</span>
          <span aria-hidden>→</span>
          <span className="font-medium text-ink">
            {item.answer ?? UNANSWERED[item.unanswered ?? "dismissed"]}
          </span>
        </div>
      )
    case "thinking":
      return (
        <div data-item="thinking">
          <Thinking thought={item} />
        </div>
      )
    case "message":
      return (
        <div data-item="message" className="group/message">
          <Markdown text={item.text} />
          {!writing && (
            <div
              data-actions
              className="-ml-2 mt-2 flex opacity-0 group-hover/message:opacity-100 focus-within:opacity-100"
            >
              <CopyButton text={item.text} label="message" />
            </div>
          )}
        </div>
      )
    case "tool_call":
      return <ToolCall item={item} />
  }
}

function Prompt({ text, steered }: { text: string; steered?: boolean }) {
  return (
    <div
      data-item="prompt"
      data-steered={steered || undefined}
      className="ml-12 flex flex-col items-end gap-1"
    >
      {steered && (
        <span className="font-pixel text-pixel-label text-muted-foreground uppercase">
          Steered
        </span>
      )}
      <span className="border bg-paper-well px-4 py-3 whitespace-pre-wrap">
        {text}
      </span>
    </div>
  )
}

function ToolCall({
  item,
}: {
  item: Extract<ConversationItem, { kind: "tool_call" }>
}) {
  return (
    <div
      data-item="tool-call"
      data-state={item.state}
      className={cn(
        "border font-mono text-code",
        item.state === "failed" && "border-destructive",
        item.state === "stopped" && "text-muted-foreground"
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
    </div>
  )
}
