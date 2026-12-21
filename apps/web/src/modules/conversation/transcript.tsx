import { useNavigate } from "@tanstack/react-router"
import type {
  Attachment,
  Conversation,
  ConversationItem,
} from "@workbench/host-api"
import { ArrowDownIcon, GitForkIcon } from "lucide-react"

import { Marker, MarkerContent } from "@/components/ui/marker"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { useHost, useSessions } from "@/modules/connection"

import { sent } from "./composer/attaching"
import { CopyButton } from "./copy"
import { Markdown } from "./markdown"
import { Prompt, type PromptActions } from "./prompt"
import { loadDrafts, seedComposer } from "./rework-handoff"
import { Thinking } from "./thinking"
import { ToolRun } from "./tool-calls/run"
import { blocksOf } from "./tool-calls/runs"
import { ToolCall } from "./tool-calls/tool-call"

/**
 * A Session's Conversation as it reads: my Prompts on the right, in a box,
 * as I typed them; the Agent's thinking, then its Messages as markdown;
 * its Tool Calls as they run, reading and running folded into Runs. A caret while the Agent is working, and a
 * quiet mark once the Run settles, or where a person stopped it, or where
 * a restart of the Host cut it off. A Question the Agent asked stays, with
 * its answer. It follows the newest, unless I scroll up to read back.
 */
export function Transcript({
  sessionId,
  conversation,
}: {
  sessionId: string
  conversation: Conversation
}) {
  const host = useHost()
  const navigate = useNavigate()
  const sessions = useSessions()
  const working = conversation.status === "working"
  const going = conversation.status !== "idle"
  const { items } = conversation
  const last = items.at(-1)?.kind
  const stopped = last === "stopped" || last === "interrupted"

  const parentId =
    conversation.forkedFrom ??
    sessions.find((s) => s.id === sessionId)?.forkedFrom
  const parent = parentId ? sessions.find((s) => s.id === parentId) : undefined

  const openSession = (id: string) =>
    void navigate({ to: "/sessions/$id", params: { id } })

  const promptIndexes = new Map<number, number>()
  let count = 0
  items.forEach((item, index) => {
    if (item.kind === "prompt" && !item.steered)
      promptIndexes.set(index, count++)
  })

  const promptActions = (
    promptIndex: number,
    text: string,
    attachments: Attachment[] | undefined
  ): PromptActions => ({
    working: going,
    onEdit: () => {
      void (async () => {
        const drafts = await loadDrafts(host, sessionId, attachments)
        const forkId = await host.forkSession(sessionId, promptIndex)
        seedComposer(forkId, { text, drafts })
        openSession(forkId)
      })()
    },
    onRetry: () => {
      void (async () => {
        const drafts = await loadDrafts(host, sessionId, attachments)
        const forkId = await host.forkSession(sessionId, promptIndex)
        await host.prompt(forkId, text, undefined, drafts.map(sent))
        openSession(forkId)
      })()
    },
    onFork: () => {
      void (async () => {
        const forkId = await host.forkSession(sessionId, promptIndex)
        openSession(forkId)
      })()
    },
  })

  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="flex-1">
        <MessageScrollerViewport className="p-0">
          <MessageScrollerContent
            aria-label="Conversation"
            className="mx-auto w-full max-w-column px-6 py-8"
          >
            {parent && (
              <MessageScrollerItem>
                <div
                  data-lineage
                  className="flex items-center gap-2 border-b pb-2 text-small text-graphite"
                >
                  <GitForkIcon className="size-4 shrink-0" />
                  <button
                    type="button"
                    onClick={() => openSession(parent.id)}
                    className="truncate text-indigo underline underline-offset-4 hover:text-ink"
                  >
                    Forked from {parent.name || "Untitled Session"}
                  </button>
                </div>
              </MessageScrollerItem>
            )}
            {blocksOf(items).map((block) => (
              <MessageScrollerItem key={block.index}>
                {block.kind === "run" ? (
                  <ToolRun calls={block.calls} going={block.going} />
                ) : (
                  <Item
                    sessionId={sessionId}
                    item={block.item}
                    writing={working && block.index === items.length - 1}
                    promptActions={
                      block.item.kind === "prompt" && !block.item.steered
                        ? promptActions(
                            promptIndexes.get(block.index) ?? 0,
                            block.item.text,
                            block.item.attachments
                          )
                        : undefined
                    }
                  />
                )}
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
  sessionId,
  item,
  writing,
  promptActions,
}: {
  sessionId: string
  item: ConversationItem
  /** Whether the Agent is writing it still. */
  writing: boolean
  promptActions?: PromptActions
}) {
  switch (item.kind) {
    case "prompt":
      return (
        <Prompt
          sessionId={sessionId}
          text={item.text}
          attachments={item.attachments}
          skill={item.skill}
          steered={item.steered}
          actions={promptActions}
        />
      )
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
      return <ToolCall call={item} />
  }
}
