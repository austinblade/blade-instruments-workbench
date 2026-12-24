import { z } from "zod"

import { Attachment } from "./attachments.ts"
import {
  CompactionReason,
  DelegatedSubagent,
  FileChange,
  Question,
  Report,
  ToolKind,
  Unanswered,
  Waiting,
} from "./events.ts"
import { ModelChoice, Usage } from "./models.ts"

/*
 * A Session's conversation, as a Client draws it: its Status, its items in
 * order, what waits, and what it runs on. conversation.ts folds Events
 * into one.
 */

/** What a Session needs from a person (contexts/sessions/CONTEXT.md). */
export const Status = z.enum(["working", "blocked", "idle"])
export type Status = z.infer<typeof Status>

/** A Prompt the Agent read: one that started a Run, or `steered` one. */
const PromptItem = z.object({
  kind: z.literal("prompt"),
  text: z.string(),
  attachments: z.array(Attachment).optional(),
  /** The Skill it asked the Agent to follow: its text starts `/skill`. */
  skill: z.string().optional(),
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
/** Where the Agent delegated: its Subagents, each with its Brief. */
const DelegationItem = z.object({
  kind: z.literal("delegation"),
  delegationId: z.string(),
  subagents: z.array(DelegatedSubagent),
})
/**
 * The Prompt a Delegation's Reports came back in: `text`, as the Agent read
 * it, and each Report.
 */
const ReportsItem = z.object({
  kind: z.literal("reports"),
  delegationId: z.string(),
  text: z.string(),
  reports: z.array(Report),
})
/**
 * Where the Agent compacted its context, from `before` tokens to about
 * `after`; `compacting` while it works. Its reason is kept, not shown.
 */
const CompactionItem = z.object({
  kind: z.literal("compaction"),
  reason: CompactionReason,
  before: z.number().optional(),
  after: z.number().optional(),
  state: z.enum(["compacting", "done", "failed"]),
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
  DelegationItem,
  ReportsItem,
  CompactionItem,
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
  /** The Delegation whose Reports it is: the Host sent it, not a person. */
  reports: z.string().optional(),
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
  /**
   * Its context's Compaction, if one is going or has just happened: while
   * `compacting`, or `compacted` to about `after` tokens until its Agent
   * next says what it holds.
   */
  compaction: z
    .object({
      state: z.enum(["compacting", "compacted"]),
      after: z.number().optional(),
    })
    .optional(),
  /** How many times its Agent has compacted. */
  compactions: z.number().int().nonnegative().optional(),
  /** False once a person stopped it compacting automatically. */
  compactsAutomatically: z.boolean().optional(),
  /** The Session this one was forked or cloned from, if any. */
  forkedFrom: z.string().min(1).optional(),
  /** Each Delegation's Reports, by its id, once they're handed back. */
  reports: z.record(z.string(), z.array(Report)).optional(),
  /** The Suggested Prompt, until the next Run starts. */
  suggested: z.string().optional(),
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
