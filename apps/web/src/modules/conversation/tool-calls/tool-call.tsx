import type { ToolCallItem } from "@workbench/host-api"
import { ChevronRightIcon } from "lucide-react"
import { useState } from "react"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"

import { CopyButton } from "../copy"
import { ToolCallBody } from "./body"
import { readPatch } from "./patch"

/**
 * One Tool Call: what it is and what it acts on, then what it did. It is
 * open while it says something worth seeing at once: a command running,
 * with the newest of its output; a change, with its diff; anything that
 * failed, with why. Otherwise it is folded, its output a click away. In a
 * Run it is one line of the list.
 */
export function ToolCall({
  call,
  inRun = false,
}: {
  call: ToolCallItem
  inRun?: boolean
}) {
  const [opened, setOpened] = useState<boolean>()
  const open = opened ?? opensAtFirst(call)
  const failed = call.state === "failed"
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpened}
      data-item="tool-call"
      data-tool={call.tool}
      data-state={call.state}
      data-open={open}
      className={cn(
        "font-mono text-code",
        !inRun && "border",
        !inRun && failed && "border-destructive"
      )}
    >
      <div
        className={cn(
          "flex h-8 items-center gap-2",
          inRun ? "text-muted-foreground" : "pr-1 pl-3"
        )}
      >
        <CollapsibleTrigger
          data-tool-head
          className="group/call flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          {inRun && (
            <ChevronRightIcon className="size-3 shrink-0 transition-transform group-data-[state=open]/call:rotate-90" />
          )}
          <span
            data-tool-name
            className={cn(
              "shrink-0 font-medium text-foreground",
              failed && "text-destructive"
            )}
          >
            {call.name}
          </span>
          <Target text={call.target} />
        </CollapsibleTrigger>
        <Ends call={call} />
        {!inRun && (
          <ChevronRightIcon
            aria-hidden
            className={cn(
              "mr-2 size-3 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-90"
            )}
          />
        )}
      </div>
      <CollapsibleContent
        data-tool-body
        className={cn(inRun ? "mt-1 mb-2 ml-6 border" : "border-t")}
      >
        <ToolCallBody call={call} />
      </CollapsibleContent>
    </Collapsible>
  )
}

/** Open at first: running commands, changes with their diff, and failures. */
function opensAtFirst(call: ToolCallItem) {
  if (call.state === "failed") return true
  if (call.state === "running") return call.tool === "command"
  return call.tool === "change" && call.change !== undefined
}

/**
 * What a Tool Call acts on, cut from the front when it is too long, so a
 * path keeps its file's name.
 */
function Target({ text }: { text: string }) {
  return (
    <span
      data-tool-target
      title={text}
      dir="rtl"
      className="min-w-0 truncate text-left text-muted-foreground"
    >
      <bdi>{text}</bdi>
    </span>
  )
}

/**
 * How a Tool Call ended, at the end of its line: a change's lines added
 * and removed, a failed command's exit code and its output to copy, or a
 * ticker while it runs.
 */
function Ends({ call }: { call: ToolCallItem }) {
  if (call.state === "running")
    return (
      <span role="img" aria-label="Running" className="ticker mr-2 shrink-0">
        <span />
        <span />
        <span />
      </span>
    )
  const ends = []
  if (call.change) {
    const { additions, deletions } = readPatch(call.change.patch)
    ends.push(
      <span key="stat" data-stat className="shrink-0">
        <span className="text-foreground">+{additions}</span>
        {deletions > 0 && (
          <span className="text-destructive"> −{deletions}</span>
        )}
      </span>
    )
  }
  if (call.state === "failed" && call.exitCode !== undefined)
    ends.push(
      <span key="exit" data-exit className="shrink-0 text-destructive">
        Exit {call.exitCode}
      </span>
    )
  if (call.state === "failed" && call.output)
    ends.push(
      <CopyButton key="copy" text={call.output} label="output" iconOnly />
    )
  return ends
}
