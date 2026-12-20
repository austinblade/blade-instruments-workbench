import { z } from "zod"

import { Waiting, type Event } from "./events.ts"
import { ModelChoice, Usage } from "./models.ts"

/*
 * A Session's conversation, read from its Events: what a Client draws, and
 * what the Host sends as a fresh state when a Client can't catch up by
 * replay. Folded here, once, so the Host and every Client read the same
 * Events the same way.
 */

/** What a Session needs from a person (contexts/sessions/CONTEXT.md). */
export const Status = z.enum(["working", "idle"])
export type Status = z.infer<typeof Status>

/** A Prompt the Agent read: one that started a Run, or `steered` one. */
const PromptItem = z.object({
  kind: z.literal("prompt"),
  text: z.string(),
  steered: z.boolean().optional(),
})
const MessageItem = z.object({
  kind: z.literal("message"),
  id: z.string(),
  text: z.string(),
})
const ToolCallItem = z.object({
  kind: z.literal("tool_call"),
  id: z.string(),
  name: z.string(),
  target: z.string(),
  output: z.string().optional(),
  /** `stopped`: it was still running when a person stopped the Run. */
  state: z.enum(["running", "done", "failed", "stopped"]),
})
/** Where a person stopped a Run. */
const StoppedItem = z.object({ kind: z.literal("stopped") })

export const ConversationItem = z.discriminatedUnion("kind", [
  PromptItem,
  MessageItem,
  ToolCallItem,
  StoppedItem,
])
export type ConversationItem = z.infer<typeof ConversationItem>

/** A Prompt that waits while the Agent works (contexts/sessions). */
export const WaitingPrompt = z.object({
  id: z.string(),
  text: z.string(),
  waiting: Waiting,
})
export type WaitingPrompt = z.infer<typeof WaitingPrompt>

export const Conversation = z.object({
  status: Status,
  items: z.array(ConversationItem),
  /** Its Waiting Prompts, in the order they were sent. */
  waiting: z.array(WaitingPrompt),
  /** What it runs on, once that is known. */
  model: ModelChoice.nullable(),
  usage: Usage,
})
export type Conversation = z.infer<typeof Conversation>

export const emptyConversation: Conversation = {
  status: "idle",
  items: [],
  waiting: [],
  model: null,
  usage: {},
}

/** The conversation after one more Event. Never changes `conversation`. */
export function foldEvent(
  conversation: Conversation,
  event: Event
): Conversation {
  const { items, waiting } = conversation
  switch (event.type) {
    case "opened":
      return conversation
    case "prompted":
      return {
        ...conversation,
        items: [...items, { kind: "prompt", text: event.text }],
        waiting: waiting.filter((w) => w.id !== event.promptId),
      }
    case "prompt_waiting":
      return {
        ...conversation,
        waiting: [
          ...waiting,
          { id: event.promptId, text: event.text, waiting: event.waiting },
        ],
      }
    case "prompt_removed":
      return {
        ...conversation,
        waiting: waiting.filter((w) => w.id !== event.promptId),
      }
    case "steered":
      return {
        ...conversation,
        items: [...items, { kind: "prompt", text: event.text, steered: true }],
        waiting: withoutFirst(
          waiting,
          (w) => w.waiting === "steer" && w.text === event.text
        ),
      }
    case "run_started":
      return { ...conversation, status: "working" }
    case "model_chosen":
      return { ...conversation, model: event.model }
    case "usage":
      return { ...conversation, usage: event.usage }
    case "run_settled":
      return event.stopped
        ? { ...conversation, status: "idle", items: stopped(items) }
        : { ...conversation, status: "idle" }
    case "message_text":
      return { ...conversation, items: withText(items, event) }
    case "tool_call_started":
      return {
        ...conversation,
        items: [
          ...items,
          {
            kind: "tool_call",
            id: event.toolCallId,
            name: event.name,
            target: event.target,
            state: "running",
          },
        ],
      }
    case "tool_call_ended":
      return {
        ...conversation,
        items: items.map((item) =>
          item.kind === "tool_call" && item.id === event.toolCallId
            ? {
                ...item,
                output: event.output,
                state: event.failed ? "failed" : "done",
              }
            : item
        ),
      }
  }
}

/** Every Event in order, from `from`. */
export const foldEvents = (
  events: readonly Event[],
  from: Conversation = emptyConversation
) => events.reduce(foldEvent, from)

/** `list` without the first item that `match`es. */
function withoutFirst<T>(list: T[], match: (item: T) => boolean) {
  const at = list.findIndex(match)
  return at === -1 ? list : list.filter((_, i) => i !== at)
}

/** The Run's items once a person stopped it: what was running, stopped. */
function stopped(items: ConversationItem[]): ConversationItem[] {
  return [
    ...items.map((item) =>
      item.kind === "tool_call" && item.state === "running"
        ? { ...item, state: "stopped" as const }
        : item
    ),
    { kind: "stopped" },
  ]
}

function withText(
  items: ConversationItem[],
  { messageId, text }: Extract<Event, { type: "message_text" }>
): ConversationItem[] {
  const at = items.findIndex(
    (item) => item.kind === "message" && item.id === messageId
  )
  if (at === -1) return [...items, { kind: "message", id: messageId, text }]
  return items.map((item, i) =>
    i === at && item.kind === "message"
      ? { ...item, text: item.text + text }
      : item
  )
}
