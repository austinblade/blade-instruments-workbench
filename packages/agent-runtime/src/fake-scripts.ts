import type { Pause, ReplyPart, Script } from "./fake-script.ts"

/**
 * The Fake Runtime's scripted replies, waiting in order: those for every
 * Session, and those for the Sessions of one Named Agent, by its name,
 * which come first.
 */
export class FakeScripts {
  private readonly any: Script[] = []
  private readonly byAgent = new Map<string, Script[]>()

  add(parts: ReplyPart[], pause: Pause, agent?: string) {
    if (!agent) return void this.any.push({ parts, pause })
    this.byAgent.set(agent, [
      ...(this.byAgent.get(agent) ?? []),
      { parts, pause },
    ])
  }

  /** The next script for a Session that is `agent`, if any is waiting. */
  next(agent: string | undefined): Script | undefined {
    return (agent && this.byAgent.get(agent)?.shift()) || this.any.shift()
  }
}
