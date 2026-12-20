import { z } from "zod"

import type { Event } from "./events.ts"

/*
 * A Session's conversation, read from its Events: what a Client draws, and
 * what the Host sends as a fresh state when a Client can't catch up by
 * replay. Folded here, once, so the Host and every Client read the same
 * Events the same way.
 */

/** What a Session needs from a person (contexts/sessions/CONTEXT.md). */
export const Status = z.enum(["working", "idle"])
export type Status = z.infer<typeof Status>

const PromptItem = z.object({ kind: z.literal("prompt"), text: z.string() })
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
  state: z.enum(["running", "done", "failed"]),
})

export const ConversationItem = z.discriminatedUnion("kind", [
  PromptItem,
  MessageItem,
  ToolCallItem,
])
export type ConversationItem = z.infer<typeof ConversationItem>

export const Conversation = z.object({
  status: Status,
  items: z.array(ConversationItem),
})
export type Conversation = z.infer<typeof Conversation>

export const emptyConversation: Conversation = { status: "idle", items: [] }

/** The conversation after one more Event. Never changes `conversation`. */
export function foldEvent(
  conversation: Conversation,
  event: Event
): Conversation {
  const { items } = conversation
  switch (event.type) {
    case "opened":
      return conversation
    case "prompted":
      return {
        ...conversation,
        items: [...items, { kind: "prompt", text: event.text }],
      }
    case "run_started":
      return { ...conversation, status: "working" }
    case "run_settled":
      return { ...conversation, status: "idle" }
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
