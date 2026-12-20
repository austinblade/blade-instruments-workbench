import { z } from "zod"

import { ModelChoice, Usage } from "./models.ts"

/*
 * A Session's Events: the closed set of things that can happen in one, in
 * the workbench's words (contexts/sessions/CONTEXT.md). The Host numbers
 * each one in its Session's Event Log; a Client follows them to draw the
 * conversation.
 */

export const SessionId = z.string().min(1)
export type SessionId = z.infer<typeof SessionId>

/** The Session opened, in its Project's folder: the first Event of every one. */
const Opened = z.object({ type: z.literal("opened"), project: z.string() })
/**
 * A person asked the Agent something, and a Run starts on it. `promptId` is
 * the Waiting Prompt it was, if it was queued.
 */
const Prompted = z.object({
  type: z.literal("prompted"),
  text: z.string(),
  promptId: z.string().optional(),
})
/** How a Prompt sent while a Run is going waits (contexts/sessions). */
export const Waiting = z.enum(["steer", "queue"])
export type Waiting = z.infer<typeof Waiting>
/** A Prompt sent while the Agent works waits: steered or queued. */
const PromptWaiting = z.object({
  type: z.literal("prompt_waiting"),
  promptId: z.string(),
  text: z.string(),
  waiting: Waiting,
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
/** The Agent started using a tool: its name and what it acts on. */
const ToolCallStarted = z.object({
  type: z.literal("tool_call_started"),
  toolCallId: z.string(),
  name: z.string(),
  target: z.string(),
})
/** A Tool Call finished, with its output if it has one to show. */
const ToolCallEnded = z.object({
  type: z.literal("tool_call_ended"),
  toolCallId: z.string(),
  output: z.string().optional(),
  failed: z.boolean(),
})
/**
 * The Agent settled: the Run is over. `stopped` if a person stopped it;
 * `interrupted` if the Host stopped while it was going (adr/0010).
 */
const RunSettled = z.object({
  type: z.literal("run_settled"),
  stopped: z.boolean().optional(),
  interrupted: z.boolean().optional(),
})

/** The Session runs on `model` from its Agent's next model request. */
const ModelChosen = z.object({
  type: z.literal("model_chosen"),
  model: ModelChoice,
})
/** The Agent said what the Session has used so far. */
const UsageReported = z.object({ type: z.literal("usage"), usage: Usage })

export const Event = z.discriminatedUnion("type", [
  Opened,
  Prompted,
  PromptWaiting,
  PromptRemoved,
  Steered,
  RunStarted,
  MessageText,
  ToolCallStarted,
  ToolCallEnded,
  RunSettled,
  ModelChosen,
  UsageReported,
])
export type Event = z.infer<typeof Event>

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
