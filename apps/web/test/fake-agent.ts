import type {
  Command,
  Conversation,
  Event,
  NewAttachment,
  ReturnedPrompt,
  Waiting,
} from "@workbench/host-api"

import { FakeAttachments } from "./fake-attachments"

/*
 * The fake Host's Agent (fake-host.ts): it replies to each Prompt as a
 * Scenario scripted it, waiting to be let go on where the script says, and
 * keeps what each Prompt carries.
 */

export type Script = { parts: string[]; pause: "none" | "before" | "between" }

/** What the Agent needs of its Host: to record Events, and read a Session. */
export type AgentHost = {
  record(sessionId: string, event: Event): void
  conversation(sessionId: string): Conversation
  /** The Skill `text` names, of those the Session offers, if it names one. */
  skillOf(sessionId: string, text: string): string | undefined
}

/** A Session's Run going, which a Stop ends; where it waits, if it does. */
type Run = { stopped: boolean; release?: () => void }

export class FakeAgent {
  /** What the Sessions' Prompts carry. */
  readonly attachments = new FakeAttachments()
  /** Every `prompt` command a Client sent, in order. */
  readonly prompts: { sessionId: string; text: string }[] = []
  private readonly scripts: Script[] = []
  private readonly runs = new Map<string, Run>()
  private ids = 0
  private readonly host: AgentHost

  constructor(host: AgentHost) {
    this.host = host
  }

  /** Run a prompt/attachment/stop command; undefined for any other command. */
  run(command: Command) {
    switch (command.type) {
      case "prompt":
        this.prompts.push({ sessionId: command.sessionId, text: command.text })
        this.prompt(
          command.sessionId,
          command.text,
          command.waiting,
          command.attachments
        )
        return {}
      case "read_attachment":
        return { data: this.attachments.read(command.attachmentId) }
      case "remove_prompt":
        this.host.record(command.sessionId, {
          type: "prompt_removed",
          promptId: command.promptId,
        })
        return {}
      case "stop_run":
        return { returned: this.stop(command.sessionId) }
    }
  }

  /** The Agent's reply to the next Prompt, part by part. */
  willReply(parts: string[], pause: Script["pause"] = "none") {
    this.scripts.push({ parts, pause })
  }

  /** The Agent goes on from where it waits. */
  letReply() {
    for (const run of this.runs.values()) {
      const release = run.release
      run.release = undefined
      release?.()
    }
  }

  /** Whether the Agent waits to be let go on, in any Session. */
  get waiting() {
    return [...this.runs.values()].some((run) => run.release)
  }

  /** While the Agent works, a Prompt waits, as `waiting` says. */
  prompt(
    sessionId: string,
    text: string,
    waiting?: Waiting,
    carries?: NewAttachment[]
  ) {
    const carried = this.attachments.keep(carries)
    const attachments = carried.length ? { attachments: carried } : {}
    if (this.runs.has(sessionId)) {
      this.host.record(sessionId, {
        type: "prompt_waiting",
        promptId: `prompt-${++this.ids}`,
        text,
        ...attachments,
        waiting: waiting ?? "steer",
      })
      return
    }
    const script = this.scripts.shift() ?? { parts: ["Done."], pause: "none" }
    const run: Run = { stopped: false }
    this.runs.set(sessionId, run)
    const skill = this.host.skillOf(sessionId, text)
    this.host.record(sessionId, {
      type: "prompted",
      text,
      ...attachments,
      ...(skill ? { skill } : {}),
    })
    this.host.record(sessionId, { type: "run_started" })
    void this.reply(sessionId, run, script)
  }

  /** Stop the Run: what was waiting comes back, and nothing is sent. */
  stop(sessionId: string): ReturnedPrompt[] {
    const run = this.runs.get(sessionId)
    if (!run) return []
    const returned = this.host.conversation(sessionId).waiting
    for (const { id } of returned)
      this.host.record(sessionId, { type: "prompt_removed", promptId: id })
    run.stopped = true
    this.runs.delete(sessionId)
    this.host.record(sessionId, { type: "run_settled", stopped: true })
    return returned.map(({ text, attachments = [] }) => ({ text, attachments }))
  }

  private async reply(sessionId: string, run: Run, { parts, pause }: Script) {
    for (const [i, text] of parts.entries()) {
      if (pause === "before" ? i === 0 : pause === "between" && i > 0)
        await new Promise<void>((release) => (run.release = release))
      await new Promise((later) => setTimeout(later, 0))
      if (run.stopped) return
      this.host.record(sessionId, {
        type: "message_text",
        messageId: `m${i}`,
        text,
      })
    }
    // What I steered with reaches the Agent before the Run settles.
    for (const w of this.host.conversation(sessionId).waiting)
      if (w.waiting === "steer")
        this.host.record(sessionId, { type: "steered", text: w.text })
    this.runs.delete(sessionId)
    this.host.record(sessionId, { type: "run_settled" })
  }
}
