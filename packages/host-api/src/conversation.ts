import { z } from "zod"

import { Attachment } from "./attachments.ts"
import {
  FileChange,
  Question,
  ToolKind,
  Unanswered,
  Waiting,
  type Event,
} from "./events.ts"
import { ModelChoice, Usage } from "./models.ts"

/*
 * A Session's conversation, read from its Events: what a Client draws, and
 * what the Host sends as a fresh state when a Client can't catch up by
 * replay. Folded here, once, so the Host and every Client read the same
 * Events the same way.
 */

/** What a Session needs from a person (contexts/sessions/CONTEXT.md). */
export const Status = z.enum(["working", "blocked", "idle"])
export type Status = z.infer<typeof Status>

/** A Prompt the Agent read: one that started a Run, or `steered` one. */
const PromptItem = z.object({
  kind: z.literal("prompt"),
  text: z.string(),
  attachments: z.array(Attachment).optional(),
  steered: z.boolean().optional(),
})
const MessageItem = z.object({
  kind: z.literal("message"),
  id: z.string(),
  text: z.string(),
})
/**
 * What the Agent thought, from `startedAt` until `endedAt`. It has `ended`
 * with no `endedAt` when its Run settled first, or the times are unknown.
 */
const ThinkingItem = z.object({
  kind: z.literal("thinking"),
  id: z.string(),
  text: z.string(),
  startedAt: z.number().optional(),
  endedAt: z.number().optional(),
  ended: z.boolean().optional(),
})
/**
 * A Tool Call: what it is and acts on, its output so far or at the end,
 * the change it made, a command's exit code; when it started and ended by
 * the Host's clock, and how long the tool itself `took`, if known.
 */
const ToolCallItem = z.object({
  kind: z.literal("tool_call"),
  id: z.string(),
  name: z.string(),
  tool: ToolKind,
  target: z.string(),
  output: z.string().optional(),
  change: FileChange.optional(),
  exitCode: z.number().optional(),
  startedAt: z.number().optional(),
  endedAt: z.number().optional(),
  took: z.number().optional(),
  /** `stopped`: it was still running when the Run was stopped or cut off. */
  state: z.enum(["running", "done", "failed", "stopped"]),
})
export type ToolCallItem = z.infer<typeof ToolCallItem>
/** A Question that closed, and its answer or why it has none. */
const QuestionItem = z.object({
  kind: z.literal("question"),
  title: z.string(),
  answer: z.string().optional(),
  unanswered: Unanswered.optional(),
})
/** Where a person stopped a Run. */
const StoppedItem = z.object({ kind: z.literal("stopped") })
/** Where the Host stopped while a Run was going (adr/0010). */
const InterruptedItem = z.object({ kind: z.literal("interrupted") })

export const ConversationItem = z.discriminatedUnion("kind", [
  PromptItem,
  MessageItem,
  ThinkingItem,
  ToolCallItem,
  QuestionItem,
  StoppedItem,
  InterruptedItem,
])
export type ConversationItem = z.infer<typeof ConversationItem>

/** A Prompt that waits while the Agent works (contexts/sessions). */
export const WaitingPrompt = z.object({
  id: z.string(),
  text: z.string(),
  attachments: z.array(Attachment).optional(),
  waiting: Waiting,
})
export type WaitingPrompt = z.infer<typeof WaitingPrompt>

export const Conversation = z.object({
  status: Status,
  items: z.array(ConversationItem),
  /** Its Waiting Prompts, in the order they were sent. */
  waiting: z.array(WaitingPrompt),
  /** The Question its Agent waits on, if any: its Status is blocked. */
  question: Question.nullable(),
  /** What it runs on, once that is known. */
  model: ModelChoice.nullable(),
  usage: Usage,
})
export type Conversation = z.infer<typeof Conversation>

export const emptyConversation: Conversation = {
  status: "idle",
  items: [],
  waiting: [],
  question: null,
  model: null,
  usage: {},
}

/** Events about a person's Prompts, rather than the Agent's work. */
const PROMPT_EVENTS = new Set<Event["type"]>([
  "opened",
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
  return PROMPT_EVENTS.has(event.type)
    ? foldPrompt(conversation, event)
    : foldWork(conversation, event)
}

function foldPrompt(conversation: Conversation, event: Event): Conversation {
  const { items, waiting } = conversation
  switch (event.type) {
    case "opened":
    case "renamed":
    case "pinned":
    case "archived":
    case "read":
      return conversation
    case "prompted":
      return {
        ...conversation,
        items: [
          ...items,
          { kind: "prompt", text: event.text, ...carried(event) },
        ],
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
    case "usage":
      return { ...conversation, usage: event.usage }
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
