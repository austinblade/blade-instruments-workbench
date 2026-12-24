import type { CompactionReason } from "@workbench/host-api"

import type { Context, Received, Run } from "./fake-script.ts"
import type { AgentEvent, RuntimeKeep, RuntimeKept } from "./port.ts"

/*
 * How the Fake Runtime's Agent compacts (adr/0014). A scripted
 * `{ context }` turn says how many tokens its context holds; once that is
 * past where the Host told it to compact (`budgets`), it compacts before
 * its next model request, and its Run carries on. `{ tooLong: true }` is a
 * request its Model refused: it compacts and retries, unless it doesn't
 * compact automatically. A person's Compact now waits for the turn to end.
 *
 * Each Compaction is in `compactions`, with what the Agent kept word for
 * word, as `keepWith` said (every Prompt it read, until a Host says), and
 * its summary of what it removed: the Prompts it read since it last
 * compacted.
 */

/** A Compaction the Agent made, and what it kept of its context. */
export type Compaction = {
  sessionId: string
  reason: CompactionReason
  before: number
  after: number
  kept: RuntimeKept
  summary: string
  /** What a person said the summary should keep, if they did. */
  instructions?: string
}

/** What the Fake Runtime tells compaction of a Session. */
export type Compacted = {
  emit(sessionId: string, event: AgentEvent): void
  /** The window of the Model the Session runs on, if known. */
  window(sessionId: string): number | undefined
  /** Everything every Session's Agent read, in order. */
  received: readonly Received[]
  run(sessionId: string): Run | undefined
  /** How long a Compaction takes, in ms. */
  delay(): number
}

export class FakeCompaction {
  /** Where the Host told each Session to compact; null for not at all. */
  readonly budgets = new Map<string, number | null>()
  /** Every Compaction every Session's Agent made, in order. */
  readonly compactions: Compaction[] = []
  private readonly tokens = new Map<string, number>()
  /** A person asked: with what the summary should keep, if they said. */
  private readonly asked = new Map<string, string | undefined>()
  private readonly compacting = new Set<string>()
  /** How much of `received` each Session's last summary covered. */
  private readonly summarisedTo = new Map<string, number>()
  private keep?: RuntimeKeep

  private readonly of: Compacted
  constructor(of: Compacted) {
    this.of = of
  }

  keepWith(keep: RuntimeKeep) {
    this.keep = keep
  }

  at(sessionId: string, tokens: number | null) {
    this.budgets.set(sessionId, tokens)
  }

  /** A person asked: now, or once the current turn ends. */
  async now(sessionId: string, instructions?: string) {
    if (this.compacting.has(sessionId))
      throw new Error("The Agent is compacting already")
    if (this.of.run(sessionId)) this.asked.set(sessionId, instructions)
    else void this.compact(sessionId, "asked", instructions)
  }

  /** A turn took the context to `part.context` tokens. */
  turn(sessionId: string, part: Context) {
    this.tokens.set(sessionId, part.context)
    const budget = this.budgets.get(sessionId)
    this.of.emit(sessionId, {
      type: "usage",
      usage: {
        contextTokens: part.context,
        ...known("window", this.of.window(sessionId)),
        ...known("budget", budget ?? undefined),
        ...known("cacheRead", part.cacheRead),
        ...known("cacheWrite", part.cacheWrite),
      },
    })
  }

  /** A turn ended: compact if asked, or past the budget. */
  async afterTurn(sessionId: string) {
    if (this.asked.has(sessionId)) {
      const instructions = this.asked.get(sessionId)
      this.asked.delete(sessionId)
      return void (await this.compact(sessionId, "asked", instructions))
    }
    const budget = this.budgets.get(sessionId)
    const tokens = this.tokens.get(sessionId) ?? 0
    if (budget != null && tokens > budget)
      await this.compact(sessionId, "budget")
  }

  /** The Model refused a request for too long a context: whether to retry. */
  async tooLong(sessionId: string) {
    if (this.budgets.get(sessionId) === null) return false
    const window = this.of.window(sessionId)
    if (window !== undefined) this.tokens.set(sessionId, window)
    await this.compact(sessionId, "too_long")
    return true
  }

  async compact(
    sessionId: string,
    reason: CompactionReason,
    instructions?: string
  ) {
    const before = this.tokens.get(sessionId) ?? 0
    this.compacting.add(sessionId)
    this.of.emit(sessionId, { type: "compacting", reason })
    const kept = await this.kept(sessionId)
    const summary = this.summarise(sessionId)
    const words = kept.prompts.join(" ").length / 4
    const after = Math.min(before, 20_000 + Math.ceil(words))
    const delay = this.of.delay()
    if (delay) await sleep(delay)
    this.tokens.set(sessionId, after)
    this.compactions.push({
      sessionId,
      reason,
      before,
      after,
      kept,
      summary,
      ...(instructions && { instructions }),
    })
    this.compacting.delete(sessionId)
    this.of.emit(sessionId, {
      type: "compacted",
      reason,
      before,
      after,
      summary,
    })
  }

  private async kept(sessionId: string): Promise<RuntimeKept> {
    if (this.keep) return this.keep(sessionId)
    return {
      prompts: this.read(sessionId, 0),
      summarised: 0,
      summaries: this.compactions
        .filter((c) => c.sessionId === sessionId)
        .map((c) => c.summary),
      read: [],
      changed: [],
    }
  }

  /** The Prompts read since the last summary, as the summary of them. */
  private summarise(sessionId: string) {
    const from = this.summarisedTo.get(sessionId) ?? 0
    this.summarisedTo.set(sessionId, this.of.received.length)
    return `Worked on: ${this.read(sessionId, from).join("; ")}`
  }

  private read(sessionId: string, from: number) {
    return this.of.received
      .slice(from)
      .filter((r) => r.sessionId === sessionId)
      .map((r) => r.text)
  }

  forget(sessionId: string) {
    for (const map of [this.budgets, this.tokens, this.summarisedTo])
      map.delete(sessionId)
    this.asked.delete(sessionId)
  }
}

const known = <K extends string>(key: K, value: number | undefined) =>
  value === undefined ? {} : ({ [key]: value } as Record<K, number>)

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
