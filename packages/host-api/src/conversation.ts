import type { Attachment } from "./attachments.ts"
import {
  emptyConversation,
  type Conversation,
  type ConversationItem,
  type WaitingPrompt,
} from "./conversation-items.ts"
import { CONTEXT_EVENTS, foldContext } from "./conversation-context.ts"
import { DELEGATE_TOOL, Unanswered, type Event } from "./events.ts"

/*
 * A Session's conversation, read from its Events: what a Client draws, and
 * what the Host sends as a fresh state when a Client can't catch up by
 * replay. Folded here, once, so the Host and every Client read the same
 * Events the same way.
 */

/** Events about a person's Prompts, rather than the Agent's work. */
const PROMPT_EVENTS = new Set<Event["type"]>([
  "opened",
  "titled",
  "renamed",
  "pinned",
  "archived",
  "read",
  "prompted",
  "prompt_waiting",
  "prompt_removed",
  "steered",
])

/** The conversation after one more Event. Never changes `conversation`. */
export function foldEvent(
  conversation: Conversation,
  event: Event
): Conversation {
  if (event.type === "prompt_suggested")
    return { ...conversation, suggested: event.text }
  // A Prompt that starts the next Run takes the Suggested Prompt away.
  if (
    conversation.suggested !== undefined &&
    (event.type === "prompted" || event.type === "run_started")
  ) {
    const { suggested: _gone, ...rest } = conversation
    return foldEvent(rest, event)
  }
  if (event.type === "delegated" || event.type === "reported")
    return foldDelegation(conversation, event)
  if (CONTEXT_EVENTS.has(event.type)) return foldContext(conversation, event)
  return PROMPT_EVENTS.has(event.type)
    ? foldPrompt(conversation, event)
    : foldWork(conversation, event)
}

function foldPrompt(conversation: Conversation, event: Event): Conversation {
  const { items, waiting } = conversation
  switch (event.type) {
    case "opened":
      return event.forkedFrom
        ? { ...conversation, forkedFrom: event.forkedFrom }
        : conversation
    case "titled":
    case "renamed":
    case "pinned":
    case "archived":
    case "read":
      return conversation
    case "prompted":
      return {
        ...conversation,
        items: [...items, promptItem(conversation, event)],
        waiting: waiting.filter((w) => w.id !== event.promptId),
      }
    case "prompt_waiting":
      return {
        ...conversation,
        waiting: [
          ...waiting,
          {
            id: event.promptId,
            text: event.text,
            ...carried(event),
            waiting: event.waiting,
            ...(event.reports && { reports: event.reports }),
          },
        ],
      }
    case "prompt_removed":
      return {
        ...conversation,
        waiting: waiting.filter((w) => w.id !== event.promptId),
      }
    case "steered": {
      const read = (w: WaitingPrompt) =>
        w.waiting === "steer" && w.text === event.text
      const steer = waiting.find(read)
      return {
        ...conversation,
        items: [
          ...items,
          {
            kind: "prompt",
            text: event.text,
            ...(steer && carried(steer)),
            steered: true,
          },
        ],
        waiting: withoutFirst(waiting, read),
      }
    }
    default:
      return conversation
  }
}

function foldWork(conversation: Conversation, event: Event): Conversation {
  const { items } = conversation
  switch (event.type) {
    case "run_started":
      return { ...conversation, status: "working" }
    case "model_chosen":
      return { ...conversation, model: event.model }
    case "run_settled":
      return settled(closed(conversation, { unanswered: "ended" }), event)
    case "question_asked":
      return { ...conversation, question: event.question, status: "blocked" }
    case "question_answered":
      return conversation.question?.id === event.questionId
        ? closed(conversation, event)
        : conversation
    case "message_text":
      return { ...conversation, items: withText(items, event) }
    case "thinking_text":
      return { ...conversation, items: withThought(items, event) }
    case "thinking_ended":
      return {
        ...conversation,
        items: items.map((item) =>
          item.kind === "thinking" && item.id === event.thinkingId
            ? {
                ...item,
                ...(event.at === undefined
                  ? { ended: true }
                  : { endedAt: event.at }),
              }
            : item
        ),
      }
    case "tool_call_started":
    case "tool_call_output":
    case "tool_call_ended":
      return { ...conversation, items: withToolCall(items, event) }
    default:
      return conversation
  }
}

/** The conversation once the Agent delegated, or its Subagents reported. */
function foldDelegation(
  conversation: Conversation,
  event: Extract<Event, { type: "delegated" | "reported" }>
): Conversation {
  if (event.type === "delegated")
    return { ...conversation, items: withDelegation(conversation.items, event) }
  return {
    ...conversation,
    reports: { ...conversation.reports, [event.delegationId]: event.reports },
  }
}

/** A Prompt's item: a person's, or the Reports of a Delegation. */
function promptItem(
  { reports }: Conversation,
  event: Extract<Event, { type: "prompted" }>
): ConversationItem {
  if (event.reports === undefined)
    return { kind: "prompt", text: event.text, ...named(event) }
  return {
    kind: "reports",
    delegationId: event.reports,
    text: event.text,
    reports: reports?.[event.reports] ?? [],
  }
}

/**
 * `items` once the Agent delegated: the Delegation stands in for the Tool
 * Call it was made by, or follows what is there.
 */
function withDelegation(
  items: ConversationItem[],
  { delegationId, subagents }: Extract<Event, { type: "delegated" }>
): ConversationItem[] {
  const item: ConversationItem = { kind: "delegation", delegationId, subagents }
  const at = items.findLastIndex(
    (i) =>
      i.kind === "tool_call" &&
      i.name === DELEGATE_TOOL &&
      i.state === "running"
  )
  return at === -1 ? [...items, item] : items.with(at, item)
}

/** Every Event in order, from `from`. */
export const foldEvents = (
  events: readonly Event[],
  from: Conversation = emptyConversation
) => events.reduce(foldEvent, from)

type ToolCallEvent = Extract<
  Event,
  { type: "tool_call_started" | "tool_call_output" | "tool_call_ended" }
>

/** `items` with a Tool Call started, or its output or end. */
function withToolCall(
  items: ConversationItem[],
  event: ToolCallEvent
): ConversationItem[] {
  if (event.type === "tool_call_started")
    return [
      ...items,
      {
        kind: "tool_call",
        id: event.toolCallId,
        name: event.name,
        tool: event.kind ?? "other",
        target: event.target,
        startedAt: event.at,
        state: "running",
      },
    ]
  return items.map((item) => {
    if (item.kind !== "tool_call" || item.id !== event.toolCallId) return item
    if (event.type === "tool_call_output")
      return item.state === "running" ? { ...item, output: event.output } : item
    const { output, change, exitCode, took, at } = event
    return {
      ...item,
      output,
      change,
      exitCode,
      took,
      endedAt: at,
      state: event.failed ? "failed" : "done",
    }
  })
}

/** The conversation once its Question, if any, closes as `how` says. */
function closed(
  conversation: Conversation,
  how: { answer?: string; unanswered?: Unanswered }
): Conversation {
  const { question, status, items } = conversation
  if (!question) return conversation
  const item: ConversationItem =
    how.answer !== undefined
      ? { kind: "question", title: question.title, answer: how.answer }
      : {
          kind: "question",
          title: question.title,
          unanswered: how.unanswered ?? "dismissed",
        }
  return {
    ...conversation,
    question: null,
    status: status === "blocked" ? "working" : status,
    items: [...items, item],
  }
}

/** `list` without the first item that `match`es. */
/** What a Prompt carries, if anything: none is no field at all. */
const carried = ({ attachments }: { attachments?: Attachment[] }) =>
  attachments?.length ? { attachments } : {}

/** What a Prompt carried, and the Skill it named, as its item keeps them. */
const named = (event: { attachments?: Attachment[]; skill?: string }) => ({
  ...carried(event),
  ...(event.skill ? { skill: event.skill } : {}),
})

function withoutFirst<T>(list: T[], match: (item: T) => boolean) {
  const at = list.findIndex(match)
  return at === -1 ? list : list.filter((_, i) => i !== at)
}

/**
 * The conversation once its Run settles. Stopped or cut off, what was
 * running is stopped and a mark ends it; cut off, the steers still waiting
 * have no Run to steer, so they wait as queued Prompts.
 */
function settled(
  conversation: Conversation,
  { stopped, interrupted }: Extract<Event, { type: "run_settled" }>
): Conversation {
  const ended = conversation.items.map(thoughtEnded)
  if (!stopped && !interrupted)
    return { ...conversation, status: "idle", items: ended }
  const items: ConversationItem[] = [
    ...ended.map((item) =>
      item.kind === "tool_call" && item.state === "running"
        ? { ...item, state: "stopped" as const }
        : item
    ),
    { kind: interrupted ? "interrupted" : "stopped" },
  ]
  const waiting = interrupted
    ? conversation.waiting.map((w) => ({ ...w, waiting: "queue" as const }))
    : conversation.waiting
  return { ...conversation, status: "idle", items, waiting }
}

/** Thinking still open once its Run settles has ended, when unknown. */
const thoughtEnded = (item: ConversationItem): ConversationItem =>
  item.kind === "thinking" && item.endedAt === undefined && !item.ended
    ? { ...item, ended: true }
    : item

function withThought(
  items: ConversationItem[],
  { thinkingId, text, at }: Extract<Event, { type: "thinking_text" }>
): ConversationItem[] {
  const found = items.some(
    (item) => item.kind === "thinking" && item.id === thinkingId
  )
  if (!found)
    return [
      ...items,
      {
        kind: "thinking",
        id: thinkingId,
        text,
        ...(at === undefined ? {} : { startedAt: at }),
      },
    ]
  return items.map((item) =>
    item.kind === "thinking" && item.id === thinkingId
      ? { ...item, text: item.text + text }
      : item
  )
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
