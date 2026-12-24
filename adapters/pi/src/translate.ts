import { randomUUID } from "node:crypto"
import type { JsonAgentSessionEvent } from "@earendil-works/pi-coding-agent"
import type { AgentEvent } from "@workbench/agent-runtime"

import { compactionEvent } from "./compaction.ts"
import { changeOf, exitCodeOf, kindOf } from "./tools.ts"

/*
 * The anticorruption layer's inbound half (adr/0003): pi's session events
 * read as the workbench's Events, for one Session. pi's names end here.
 * What the port can't say yet is dropped and logged, once per kind per
 * Session, so a new kind shows up without flooding the log.
 *
 *   agent_start, or a prompt pi started      → run_started
 *   an assistant message's text deltas        → message_text
 *   its thinking deltas, and thinking_end     → thinking_text, _ended
 *   tool_execution_start / _update / _end     → tool_call_started / _output
 *                                               / _ended (tools.ts)
 *   a user message that is the oldest steer   → steered
 *   agent_settled                             → run_settled
 *
 * A Run settles on `agent_settled`, never `agent_end`: retries, compaction
 * and queued Prompts can follow an `agent_end` (pi's docs/rpc.md).
 */

type Assistant = Extract<
  Extract<JsonAgentSessionEvent, { type: "message_end" }>["message"],
  { role: "assistant" }
>

/** Which argument says what a tool acts on, in the order they're tried. */
const TARGETS = ["path", "file_path", "command", "pattern", "url", "query"]

export class Translation {
  private running = false
  private messages = 0
  private thoughts = 0
  /** The thinking going on, if the Agent is thinking. */
  private thinking: string | undefined
  /** The Message being written, and the text it has streamed so far. */
  private message: { id: string; streamed: string } | undefined
  private readonly dropped = new Set<string>()
  /** What each running tool was called with, by its id: how it ends needs it. */
  private readonly tools = new Map<string, { name: string; args: unknown }>()
  /**
   * Steers sent that pi hasn't read yet, oldest first: the text a person
   * wrote, and whether a message pi gives back is the one it was sent.
   */
  private readonly steers: {
    text: string
    is: (message: string) => boolean
  }[] = []

  /**
   * What each Message id starts with: the Session's id and this child's,
   * since a resumed Session's new child counts its Messages from one again.
   */
  private readonly prefix: string
  private readonly sessionId: string
  private readonly log: (line: string) => void

  constructor(sessionId: string, log: (line: string) => void) {
    this.sessionId = sessionId
    this.prefix = `${sessionId}/${randomUUID().slice(0, 8)}`
    this.log = log
  }

  /** Whether a Run is going. */
  get working() {
    return this.running
  }

  /**
   * A steer was sent as `sent`: pi reads it as a user message at its next
   * turn. `text` is what the person wrote. pi gives the message back as
   * `sent`, or as `sent` says it does (prompt-message.ts, `echoes`).
   */
  steering(text: string, sent: string | ((message: string) => boolean) = text) {
    const is =
      typeof sent === "string" ? (message: string) => message === sent : sent
    this.steers.push({ text, is })
  }

  /**
   * Steers pi gave back unread, as it was sent them: they will never be
   * read. Says what the person wrote of each.
   */
  tookBack(sent: readonly string[]) {
    return sent.map((message) => {
      const at = this.steers.findIndex((steer) => steer.is(message))
      return at === -1 ? message : this.steers.splice(at, 1)[0]!.text
    })
  }

  /** pi took up a Prompt and started a Run. */
  started(): AgentEvent[] {
    if (this.running) return []
    this.running = true
    return [{ type: "run_started" }]
  }

  /** The Run is over, whatever pi says: it was stopped, or pi has gone. */
  settled(): AgentEvent[] {
    if (!this.running) return []
    this.running = false
    this.message = undefined
    this.steers.length = 0
    return [...this.thought(), { type: "run_settled" }]
  }

  /** The workbench's Events one of pi's session events means. */
  read(event: JsonAgentSessionEvent): AgentEvent[] {
    switch (event.type) {
      case "agent_start":
        return this.started()
      case "agent_settled":
        return this.settled()
      case "message_start":
        if (event.message.role === "user") return this.readUser(event.message)
        if (event.message.role === "assistant")
          this.message = {
            id: `${this.prefix}/m${++this.messages}`,
            streamed: "",
          }
        return []
      case "message_update":
        return this.update(event.assistantMessageEvent)
      case "message_end":
        return event.message.role === "assistant"
          ? this.ended(event.message)
          : []
      case "tool_execution_start":
        this.tools.set(event.toolCallId, {
          name: event.toolName,
          args: event.args,
        })
        return [
          {
            type: "tool_call_started",
            toolCallId: event.toolCallId,
            name: event.toolName,
            kind: kindOf(event.toolName),
            target: targetOf(event.args),
          },
        ]
      case "tool_execution_update": {
        const output = textOf(event.partialResult)
        return output === undefined
          ? []
          : [{ type: "tool_call_output", toolCallId: event.toolCallId, output }]
      }
      case "tool_execution_end":
        return [this.toolEnded(event)]
      case "compaction_start":
      case "compaction_end":
        return [compactionEvent(event)]
      default:
        return this.drop(event.type)
    }
  }

  /** How a tool ended: its output, the change it made, its exit code. */
  private toolEnded(
    event: Extract<JsonAgentSessionEvent, { type: "tool_execution_end" }>
  ): AgentEvent {
    const { toolCallId, result, isError } = event
    const called = this.tools.get(toolCallId)
    this.tools.delete(toolCallId)
    const change = isError
      ? undefined
      : called && changeOf(called.name, called.args, result)
    return {
      type: "tool_call_ended",
      toolCallId,
      output: textOf(result),
      failed: isError,
      change,
      exitCode: exitCodeOf(result),
      took: event.durationMs,
    }
  }

  /** A user message: a steer, if it is the oldest one waiting. */
  private readUser(message: { content: unknown }): AgentEvent[] {
    const text =
      typeof message.content === "string"
        ? message.content
        : (textOf({ content: message.content }) ?? "")
    if (!this.steers[0]?.is(text)) return []
    const steer = this.steers.shift()!
    return [{ type: "steered", text: steer.text }]
  }

  private update(
    update: Extract<
      JsonAgentSessionEvent,
      { type: "message_update" }
    >["assistantMessageEvent"]
  ): AgentEvent[] {
    switch (update.type) {
      case "thinking_start":
        return [...this.thought(), ...this.think()]
      case "thinking_delta":
        return this.think(update.delta)
      case "thinking_end":
        return this.thought()
      case "text_delta": {
        const message = this.current()
        message.streamed += update.delta
        return [
          ...this.thought(),
          { type: "message_text", messageId: message.id, text: update.delta },
        ]
      }
      default:
        return []
    }
  }

  /** The Agent thinks `text` more, in the thinking going on or a new one. */
  private think(text = ""): AgentEvent[] {
    this.thinking ??= `${this.prefix}/k${++this.thoughts}`
    return text
      ? [{ type: "thinking_text", thinkingId: this.thinking, text }]
      : []
  }

  /** The thinking going on, if any, has ended. */
  private thought(): AgentEvent[] {
    const thinkingId = this.thinking
    this.thinking = undefined
    return thinkingId ? [{ type: "thinking_ended", thinkingId }] : []
  }

  /**
   * The authoritative Message: whatever of its text didn't stream arrives
   * now. Text that disagrees with what streamed can't be taken back.
   */
  private ended(message: Assistant): AgentEvent[] {
    const { id, streamed } = this.current()
    this.message = undefined
    if (message.stopReason === "error")
      this.log(
        `The Agent's reply failed, which the port can't say yet: ${String(message.errorMessage)}`
      )
    const text = message.content
      .flatMap((part) => (isText(part) ? [part.text] : []))
      .join("")
    if (text.length > streamed.length && text.startsWith(streamed))
      return [
        {
          type: "message_text",
          messageId: id,
          text: text.slice(streamed.length),
        },
      ]
    if (text !== streamed && text.length > 0)
      this.log(`Message ${id} ended with text other than it streamed`)
    return []
  }

  private current() {
    return (this.message ??= {
      id: `${this.prefix}/m${++this.messages}`,
      streamed: "",
    })
  }

  private drop(kind: string): AgentEvent[] {
    if (!this.dropped.has(kind)) {
      this.dropped.add(kind)
      this.log(
        `Session ${this.sessionId}: dropped pi's ${kind}, which the port can't say yet`
      )
    }
    return []
  }
}

/** What a Tool Call acts on, as one line: a path, a command, a pattern. */
export function targetOf(args: unknown): string {
  if (!args || typeof args !== "object") return ""
  const values = args as Record<string, unknown>
  for (const key of TARGETS)
    if (typeof values[key] === "string") return values[key]
  const first = Object.values(values).find((v) => typeof v === "string")
  return typeof first === "string" ? first : ""
}

/** A tool result's text, if it has any to show. */
export function textOf(result: unknown): string | undefined {
  const content = (result as { content?: unknown } | undefined)?.content
  if (!Array.isArray(content)) return undefined
  const text = content.flatMap((part) => (isText(part) ? [part.text] : []))
  return text.length ? text.join("\n") : undefined
}

const isText = (part: unknown): part is { type: "text"; text: string } =>
  typeof part === "object" &&
  part !== null &&
  (part as { type?: unknown }).type === "text" &&
  typeof (part as { text?: unknown }).text === "string"
