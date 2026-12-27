import {
  TEXT_ATTACHMENT_LIMIT,
  type Attachment,
  type Event,
  type NewAttachment,
  type ReturnedPrompt,
  type Waiting,
} from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import { EmptyPrompt, NotWaiting, TooLarge } from "./errors.ts"
import type { Offering } from "./offering.ts"
import type { Agents, AttachmentStore, Clock } from "./ports/index.ts"

/** What isn't an Event about a Session's Run: whether one is going or starting, and whether a person is stopping it. */
export type Run = {
  going: boolean
  stopping: boolean
  /** The Host is stopping it: a Subagent past its time limit. */
  outOfTime?: boolean
}

/** What prompting needs from the rest of the sessions context. */
export type PromptingNeeds = {
  agents: Agents
  clock: Clock
  attachments: AttachmentStore
  runs: Map<string, Run>
  find(id: string): Session
  record(session: Session, event: Event): void
  /** Wake a Session kept asleep, before its Agent is used. */
  awake(session: Session): Promise<void> | undefined
  /** Which Skill a Prompt names, of those its Session offers. */
  offering: Pick<Offering, "named">
  /** End the Question the Session's Agent waits on, if it waits on one. */
  endQuestion(session: Session): Promise<void>
}

/** How many bytes `base64` holds. */
const bytesIn = (base64: string) =>
  Math.floor((base64.length * 3) / 4) -
  (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0)

/** What a Prompt carries, as its Events say it: none is no field at all. */
const carrying = (attachments: Attachment[]) =>
  attachments.length ? { attachments } : {}

/**
 * A person's Prompts: one starts a Run, or waits while one is going, to
 * steer it or start the next. What a Prompt carries is kept with its
 * Session, and goes to the Agent when the Prompt does.
 */
export function createPrompting(needs: PromptingNeeds) {
  const { agents, clock, attachments, runs, find, record } = needs
  let prompts = 0

  /** What the Agent is given of what a Prompt carries: the content of each. */
  const contentOf = (session: Session, kept: Attachment[] = []) =>
    kept.map(({ name, kind, mimeType, id }) => ({
      name,
      kind,
      mimeType,
      data: attachments.read(session.id, id),
    }))

  /**
   * A Run starts on `text`: the Waiting Prompt `promptId`, if it was one,
   * and the Reports of the Delegation `reports`, if they're what it is.
   */
  const start = async (
    session: Session,
    text: string,
    kept: Attachment[] = [],
    promptId?: string,
    reports?: string
  ) => {
    await needs.awake(session)
    const run = runs.get(session.id)!
    run.going = true
    const skill = needs.offering.named(session, text)
    record(session, {
      type: "prompted",
      text,
      ...carrying(kept),
      ...(skill ? { skill } : {}),
      promptId,
      ...(reports && { reports }),
      at: clock.now(),
    })
    try {
      await agents.prompt(session.id, text, contentOf(session, kept))
    } catch (error) {
      run.going = false
      throw error
    }
  }

  /** Steer again with `texts`, which the Agent gave back. */
  const resteer = async (session: Session, texts: string[]) => {
    try {
      for (const text of texts) {
        const steer = session.waiting.find(
          (w) => w.waiting === "steer" && w.text === text
        )
        await agents.steer(
          session.id,
          text,
          contentOf(session, steer?.attachments)
        )
      }
    } catch {
      // The Run settled meanwhile: they start the next Run, as they wait.
    }
  }

  /** Keep what a Prompt carries, refusing a text file over the limit. */
  const keep = (session: Session, text: string, carried: NewAttachment[]) => {
    if (!text.trim() && !carried.length) throw new EmptyPrompt()
    const large = carried.find(
      (a) => a.kind === "text" && bytesIn(a.data) > TEXT_ATTACHMENT_LIMIT
    )
    if (large) throw new TooLarge(large.name)
    return carried.map((a) => attachments.keep(session.id, a))
  }

  /**
   * Stop a Session's Run. Nothing waiting is sent: the Waiting Prompts
   * come back, in order, for the Composer.
   */
  const stopRun = async (
    id: string,
    { outOfTime = false } = {}
  ): Promise<ReturnedPrompt[]> => {
    const session = find(id)
    const run = runs.get(id)!
    if (!run.going) return []
    run.stopping = true
    run.outOfTime = outOfTime
    const returned = [...session.waiting]
    for (const { id: promptId } of returned)
      record(session, { type: "prompt_removed", promptId })
    await needs.endQuestion(session)
    await agents.stop(id)
    return returned.map((p) => ({
      text: p.text,
      attachments: p.attachments ?? [],
    }))
  }

  return {
    /**
     * Ask a Session's Agent something: `text`, and what it `carries`.
     * While a Run is going it waits, as `waiting` says: a steer goes to
     * the Agent at once, and a queued Prompt starts the next Run.
     */
    async prompt(
      id: string,
      text: string,
      waiting: Waiting = "steer",
      carries: NewAttachment[] = []
    ) {
      const session = find(id)
      const kept = keep(session, text, carries)
      if (!runs.get(id)!.going) return start(session, text, kept)
      const steers = waiting === "steer" && agents.capabilities.steer
      const promptId = `${id}/p${++prompts}`
      record(session, {
        type: "prompt_waiting",
        promptId,
        text,
        ...carrying(kept),
        waiting: steers ? "steer" : "queue",
      })
      if (steers) await resteer(session, [text])
    },

    /**
     * `text` waits as a queued Prompt, to start the next Run; or the one
     * after a Run going now. It is the Reports of the Delegation
     * `reports`, if given.
     */
    queue(session: Session, text: string, reports?: string) {
      record(session, {
        type: "prompt_waiting",
        promptId: `${session.id}/p${++prompts}`,
        text,
        waiting: "queue",
        ...(reports && { reports }),
      })
    },

    /** The Delegation `reports`'s Reports start a Run, or wait queued. */
    async report(id: string, text: string, reports: string) {
      const session = find(id)
      if (runs.get(id)!.going) return this.queue(session, text, reports)
      return start(session, text, [], undefined, reports)
    },

    /**
     * How a Session's Run settled, as the Host records it: when, and
     * whether a person or its time limit stopped it.
     */
    settling(
      session: Session,
      event: Extract<Event, { type: "run_settled" }>
    ): Extract<Event, { type: "run_settled" }> {
      const run = runs.get(session.id)!
      const stopped = run.stopping && {
        stopped: true,
        ...(run.outOfTime && { outOfTime: true }),
      }
      run.going = run.stopping = false
      run.outOfTime = undefined
      return { ...event, ...stopped, at: clock.now() }
    },

    /** The Run settled: the next Prompt waiting starts the next one. */
    next(session: Session) {
      const next = session.waiting[0]
      if (next)
        void start(
          session,
          next.text,
          next.attachments,
          next.id,
          next.reports
        ).catch(() => {})
    },

    /** Remove a Waiting Prompt, before the Agent has it. */
    async removePrompt(id: string, promptId: string) {
      const session = find(id)
      const removed = session.waiting.find((p) => p.id === promptId)
      if (!removed) throw new NotWaiting()
      if (removed.waiting === "queue")
        return record(session, { type: "prompt_removed", promptId })
      // The Agent holds its steers: take them all back, and send the rest.
      const unread = await agents.takeBackSteers(id)
      const at = unread.indexOf(removed.text)
      if (at !== -1) {
        unread.splice(at, 1)
        record(session, { type: "prompt_removed", promptId })
      }
      await resteer(session, unread)
      if (at === -1) throw new NotWaiting()
    },

    stopRun,

    /** The content of an Attachment a Session's Prompt carried, base64. */
    readAttachment(id: string, attachmentId: string) {
      find(id)
      return attachments.read(id, attachmentId)
    },
  }
}
