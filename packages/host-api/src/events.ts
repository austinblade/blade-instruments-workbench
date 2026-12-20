import { z } from "zod"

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
/** A person asked the Agent something. */
const Prompted = z.object({ type: z.literal("prompted"), text: z.string() })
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
/** The Agent settled: the Run is over. */
const RunSettled = z.object({ type: z.literal("run_settled") })

export const Event = z.discriminatedUnion("type", [
  Opened,
  Prompted,
  RunStarted,
  MessageText,
  ToolCallStarted,
  ToolCallEnded,
  RunSettled,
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
