import { z } from "zod"

import { Attachment } from "./attachments.ts"
import { ModelChoice, Usage } from "./models.ts"

/*
 * A Session's Events: the closed set of things that can happen in one, in
 * the workbench's words (contexts/sessions/CONTEXT.md). The Host numbers
 * each one in its Session's Event Log; a Client follows them to draw the
 * conversation.
 */

export const SessionId = z.string().min(1)
export type SessionId = z.infer<typeof SessionId>

/**
 * The Session opened, in its Project's folder: the first Event of every
 * one. `at` is when, in ms since the epoch, by the Host's clock.
 */
const Opened = z.object({
  type: z.literal("opened"),
  project: z.string(),
  enabledExtensions: z.array(z.string()).optional(),
  /** The Session this one was forked or cloned from, if any. */
  forkedFrom: SessionId.optional(),
  /** The name it carries from that Session until its own first Prompt. */
  name: z.string().optional(),
  /** The Named Agent its Agent is, if not the Default Agent. */
  agent: z.string().optional(),
  /**
   * A Subagent's: the Session whose Agent delegated to it, in which
   * Delegation, and where it came in the Delegation, from 0.
   */
  delegatedBy: z
    .object({
      sessionId: SessionId,
      delegationId: z.string(),
      order: z.number().optional(),
    })
    .optional(),
  at: z.number().optional(),
})
/**
 * A person asked the Agent something, and a Run starts on it. `promptId` is
 * the Waiting Prompt it was, if it was queued; `at` is when, as `opened`'s.
 */
const Prompted = z.object({
  type: z.literal("prompted"),
  text: z.string(),
  attachments: z.array(Attachment).optional(),
  /** The Skill the Prompt asked the Agent to follow, named by `/name`. */
  skill: z.string().optional(),
  promptId: z.string().optional(),
  /** The Delegation whose Reports it is: the Host sent it, not a person. */
  reports: z.string().optional(),
  at: z.number().optional(),
})
/** How a Prompt sent while a Run is going waits (contexts/sessions). */
export const Waiting = z.enum(["steer", "queue"])
export type Waiting = z.infer<typeof Waiting>
/** A Prompt sent while the Agent works waits: steered or queued. */
const PromptWaiting = z.object({
  type: z.literal("prompt_waiting"),
  promptId: z.string(),
  text: z.string(),
  attachments: z.array(Attachment).optional(),
  waiting: Waiting,
  /** The Delegation whose Reports it is, as `prompted`'s. */
  reports: z.string().optional(),
})
/** A Waiting Prompt was removed, or went back to a Composer on Stop. */
const PromptRemoved = z.object({
  type: z.literal("prompt_removed"),
  promptId: z.string(),
})
/** The Agent read a steer, within its Run: the first one waiting with `text`. */
const Steered = z.object({ type: z.literal("steered"), text: z.string() })
/** The Agent took up a Prompt. */
const RunStarted = z.object({ type: z.literal("run_started") })
/** The Agent wrote more of a Message: `text` follows what it wrote so far. */
const MessageText = z.object({
  type: z.literal("message_text"),
  messageId: z.string(),
  text: z.string(),
})
/**
 * The Agent thought more, before it wrote or acted: `text` follows what it
 * thought so far. `at` is when, as `opened`'s.
 */
const ThinkingText = z.object({
  type: z.literal("thinking_text"),
  thinkingId: z.string(),
  text: z.string(),
  at: z.number().optional(),
})
/** The Agent stopped thinking, at `at`, and went on. */
const ThinkingEnded = z.object({
  type: z.literal("thinking_ended"),
  thinkingId: z.string(),
  at: z.number().optional(),
})
/**
 * What a Tool Call does, whatever its tool is called: it reads a file,
 * changes one, runs a command or searches. A Client shows each its way.
 */
export const ToolKind = z.enum(["read", "change", "command", "search", "other"])
export type ToolKind = z.infer<typeof ToolKind>
/**
 * The Agent started using a tool: its name, what kind of tool it is, and
 * what it acts on. `at` is when, as `opened`'s.
 */
const ToolCallStarted = z.object({
  type: z.literal("tool_call_started"),
  toolCallId: z.string(),
  name: z.string(),
  kind: ToolKind.optional(),
  target: z.string(),
  at: z.number().optional(),
})
/**
 * Progress: a running Tool Call's output so far, all of it. The Host passes
 * it on but doesn't keep it, unless the Run stops while the call is going.
 */
const ToolCallOutput = z.object({
  type: z.literal("tool_call_output"),
  toolCallId: z.string(),
  output: z.string(),
})
/** A change to a file, as a unified patch: its hunks, with their line numbers. */
export const FileChange = z.object({ path: z.string(), patch: z.string() })
export type FileChange = z.infer<typeof FileChange>
/**
 * A Tool Call finished, with its output if it has one to show: the change
 * it made to a file, and a command's exit code. `took` is how long the tool
 * itself worked, in ms, if the Agent Runtime measured it; `at` is when it
 * finished, as `opened`'s.
 */
const ToolCallEnded = z.object({
  type: z.literal("tool_call_ended"),
  toolCallId: z.string(),
  output: z.string().optional(),
  failed: z.boolean(),
  change: FileChange.optional(),
  exitCode: z.number().int().optional(),
  took: z.number().nonnegative().optional(),
  at: z.number().optional(),
})
/**
 * The Agent settled: the Run is over. `stopped` if a person stopped it;
 * `interrupted` if the Host stopped while it was going (adr/0010).
 */
const RunSettled = z.object({
  type: z.literal("run_settled"),
  stopped: z.boolean().optional(),
  interrupted: z.boolean().optional(),
  /** The Host stopped it, a Subagent past its Agent's time limit. */
  outOfTime: z.boolean().optional(),
  /** When, as `opened`'s. */
  at: z.number().optional(),
})

/**
 * Progress: the Agent's guess at the person's next Prompt, once a Run
 * settled of its own accord (a Suggested Prompt). Gone when the next Run
 * starts; never kept, never in the Agent's memory.
 */
const PromptSuggested = z.object({
  type: z.literal("prompt_suggested"),
  text: z.string().min(1),
})

/**
 * Why a Report is partial (contexts/sessions): its Subagent was stopped,
 * ran out of time, or a restart of the Host interrupted it.
 */
export const Partial = z.enum(["stopped", "out_of_time", "interrupted"])
export type Partial = z.infer<typeof Partial>

/** A Subagent of a Delegation: its Session, its Named Agent and its Brief. */
export const DelegatedSubagent = z.object({
  sessionId: SessionId,
  agent: z.string(),
  brief: z.string(),
})
export type DelegatedSubagent = z.infer<typeof DelegatedSubagent>

/** The Agent delegated: each Subagent's Session opened with its Brief. */
const Delegated = z.object({
  type: z.literal("delegated"),
  delegationId: z.string(),
  subagents: z.array(DelegatedSubagent),
  at: z.number().optional(),
})

/** The name of the Agent Tool a Session's Agent delegates with. */
export const DELEGATE_TOOL = "delegate"

/**
 * A Subagent's Report: its Agent and Brief, what it said, why it is
 * partial, if it is, and the branch its changes wait on, if it had a
 * Worktree. A Report recorded before the Host kept them has no Brief or
 * text.
 */
export const Report = z.object({
  sessionId: SessionId,
  agent: z.string(),
  brief: z.string().optional(),
  text: z.string().optional(),
  partial: Partial.optional(),
  branch: z.string().optional(),
})
export type Report = z.infer<typeof Report>

/**
 * Every Subagent of a Delegation settled, and their Reports go to the
 * Agent as one Prompt.
 */
const Reported = z.object({
  type: z.literal("reported"),
  delegationId: z.string(),
  reports: z.array(Report),
})

/**
 * In a Subagent's Session: its parent's Agent merged its Worktree, which
 * had `changes` to merge or none, and the Worktree is gone.
 */
const Merged = z.object({
  type: z.literal("merged"),
  changes: z.boolean(),
  at: z.number().optional(),
})

/**
 * A Question (contexts/sessions): the Agent asks the person something and
 * waits. It asks them to choose one of `choices`, to say yes or no to
 * `title` (with `detail`), or to write text, on one line or `long`er.
 */
export const Question = z.object({
  id: z.string().min(1),
  title: z.string(),
  kind: z.enum(["choose", "yes_no", "text"]),
  choices: z.array(z.string()).optional(),
  detail: z.string().optional(),
  placeholder: z.string().optional(),
  prefill: z.string().optional(),
  long: z.boolean().optional(),
  /** Milliseconds it waits, if it has a time limit. */
  timeLimit: z.number().int().positive().optional(),
  /** When the time limit runs out, in ms since the epoch: the Host's clock. */
  answersBy: z.number().optional(),
})
export type Question = z.infer<typeof Question>
/** A yes or no Question's answers. */
export const YES = "Yes"
export const NO = "No"

/** The Agent asked a Question, and waits for its answer. */
const QuestionAsked = z.object({
  type: z.literal("question_asked"),
  question: Question,
})
/**
 * Why a Question closed with no answer: a person dismissed it, its time
 * limit ran out, or its Run ended first.
 */
export const Unanswered = z.enum(["dismissed", "timed_out", "ended"])
export type Unanswered = z.infer<typeof Unanswered>
/** A Question closed: with the first `answer` given, or `unanswered`. */
const QuestionAnswered = z.object({
  type: z.literal("question_answered"),
  questionId: z.string(),
  answer: z.string().optional(),
  unanswered: Unanswered.optional(),
})

/** The Session runs on `model` from its Agent's next model request. */
const ModelChosen = z.object({
  type: z.literal("model_chosen"),
  model: ModelChoice,
})
/** The Agent said what the Session has used so far. */
const UsageReported = z.object({ type: z.literal("usage"), usage: Usage })

/**
 * The Agent gave the Session a Title: its name in place of its first
 * Prompt, unless a person named it.
 */
const Titled = z.object({
  type: z.literal("titled"),
  title: z.string().min(1),
  at: z.number().optional(),
})
/**
 * Why the Agent compacted (contexts/sessions, Compaction): its context
 * reached its Context Budget, it was too long for its Model, or a person
 * asked. Kept, but not shown.
 */
export const CompactionReason = z.enum(["budget", "too_long", "asked"])
export type CompactionReason = z.infer<typeof CompactionReason>
/** The Agent began compacting its context, between turns of a Run or none. */
const Compacting = z.object({
  type: z.literal("compacting"),
  reason: CompactionReason,
})
/**
 * The Agent compacted its context from `before` tokens to about `after`;
 * or it couldn't (`failed`), and its context is as it was.
 */
const Compacted = z.object({
  type: z.literal("compacted"),
  reason: CompactionReason,
  before: z.number().int().nonnegative().optional(),
  after: z.number().int().nonnegative().optional(),
  failed: z.boolean().optional(),
  /**
   * What it summarised of the span it removed; the summaries before it are
   * kept as they were (adr/0016).
   */
  summary: z.string().optional(),
})
/** A person stopped the Session compacting automatically, or started it. */
const CompactsAutomatically = z.object({
  type: z.literal("compacts_automatically"),
  on: z.boolean(),
})

/** A person named the Session: its name from now on, whatever its Title. */
const Renamed = z.object({ type: z.literal("renamed"), name: z.string() })
/** A person pinned the Session, or unpinned it. */
const Pinned = z.object({ type: z.literal("pinned"), pinned: z.boolean() })
/** A person archived the Session, or restored it. */
const Archived = z.object({
  type: z.literal("archived"),
  archived: z.boolean(),
})

/**
 * A person read the Session: they had it open, in front of them, with its
 * Run settled. What it finished is no longer unread.
 */
const Read = z.object({ type: z.literal("read") })

export const Event = z.discriminatedUnion("type", [
  Opened,
  Prompted,
  PromptWaiting,
  PromptRemoved,
  Steered,
  RunStarted,
  MessageText,
  ThinkingText,
  ThinkingEnded,
  ToolCallStarted,
  ToolCallOutput,
  ToolCallEnded,
  RunSettled,
  PromptSuggested,
  Delegated,
  Reported,
  Merged,
  QuestionAsked,
  QuestionAnswered,
  ModelChosen,
  UsageReported,
  Titled,
  Compacting,
  Compacted,
  CompactsAutomatically,
  Renamed,
  Pinned,
  Archived,
  Read,
])
export type Event = z.infer<typeof Event>

/**
 * Whether an Event is Progress (contexts/sessions/CONTEXT.md): passed to
 * Clients as it happens, but not kept in the Event Log.
 */
export const isProgress = (event: Event) =>
  event.type === "tool_call_output" || event.type === "prompt_suggested"

/** Where a Client is in a Session's Event Log: an Epoch and a Sequence. */
export const Position = z.object({
  epoch: z.string().min(1),
  sequence: z.number().int().nonnegative(),
})
export type Position = z.infer<typeof Position>

/** An Event as its Event Log keeps it: numbered within its Session and Epoch. */
export const LoggedEvent = z.object({
  sessionId: SessionId,
  epoch: z.string().min(1),
  sequence: z.number().int().positive(),
  event: Event,
})
export type LoggedEvent = z.infer<typeof LoggedEvent>
