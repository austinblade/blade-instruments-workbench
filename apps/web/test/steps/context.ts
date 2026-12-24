import type { Event } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"
import { delegated, subagentId } from "./subagents"

/*
 * Steps for See the context at the `@web` Seam (adr/0014): the context
 * meter below the Composer and the Compaction's mark in the Transcript, as
 * a person reads them, over a Host that reports Usage and Compactions as
 * Events.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** Tokens, as a Scenario writes them: "400k", "1M". */
const tokens = (written: string) => {
  const match = /^(\d+(?:\.\d+)?)([kM])$/.exec(written)
  if (!match) throw new Error(`Not a token count: ${written}`)
  return Number(match[1]) * (match[2] === "M" ? 1_000_000 : 1_000)
}

/** A Session where `events` happened, open in the Workbench. */
async function sessionWhere(...events: Event[]) {
  const w = world()
  w.sessionId = w.host.openSession("~/dev/tally")
  w.host.happen(w.sessionId, ...events)
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
}

const WORKING: Event[] = [
  { type: "prompted", text: "Now make it the default" },
  { type: "run_started" },
]

const tool = (id: string, name: string, target: string): Event[] => [
  { type: "tool_call_started", toolCallId: id, name, target },
  { type: "tool_call_ended", toolCallId: id, failed: false },
]

/** The Session's context, of a Model with a 1M window and a 400k budget. */
const context = (
  used: number,
  budget: number | undefined = 400_000
): Event => ({
  type: "usage",
  usage: { contextTokens: used, window: 1_000_000, budget },
})

export const contextSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session has used {word} of its {word} Context Budget",
    async (used: string, budget: string) => {
      await sessionWhere(context(tokens(used), tokens(budget)))
    }
  )

  step(
    "the Agent compacted from {word} to {word} at the budget, between two Tool Calls",
    async (before: string, after: string) => {
      await sessionWhere(
        ...WORKING,
        ...tool("t1", "read", "src/cli/output.ts"),
        { type: "compacting", reason: "budget" },
        {
          type: "compacted",
          reason: "budget",
          before: tokens(before),
          after: tokens(after),
        },
        ...tool("t2", "edit", "src/cli/flags.ts")
      )
    }
  )

  step("the Agent is compacting", async () => {
    await sessionWhere(
      context(401_000),
      ...WORKING,
      ...tool("t1", "read", "src/cli/output.ts"),
      { type: "compacting", reason: "budget" }
    )
  })

  step(
    "a Session on a Model with a 1M window doesn't compact automatically",
    async () => {
      await sessionWhere({ type: "compacts_automatically", on: false })
    }
  )

  step("its context is {word}", (used: string) => {
    const w = world()
    w.host.happen(w.sessionId!, context(tokens(used), undefined))
  })

  step(
    "a Session whose Subagent {string} compacted twice",
    async (agent: string) => {
      await delegated({ agent })
      const compacted: Event = {
        type: "compacted",
        reason: "budget",
        before: 160_000,
        after: 18_000,
      }
      world().host.happen(subagentId(agent), compacted, compacted)
    }
  )

  // ---- When ----------------------------------------------------------------

  step("its context reaches {word}", (used: string) => {
    const w = world()
    w.host.happen(w.sessionId!, context(tokens(used)))
  })

  step("the Session has just compacted, before its next reply", () => {
    const w = world()
    w.host.happen(
      w.sessionId!,
      ...WORKING,
      { type: "compacting", reason: "budget" },
      { type: "compacted", reason: "budget", before: 401_000, after: 34_000 }
    )
  })

  step("I open the context meter", async () => {
    const { workbench } = world()
    await poll(() => workbench.usage?.context).toBeTruthy()
    await workbench.openContextMeter()
    await poll(() => workbench.contextMeter).toBeTruthy()
  })

  // ---- Then ----------------------------------------------------------------

  step("the context meter reads {string}", async (text: string) => {
    await poll(() => world().workbench.usage?.context).toBe(text)
  })

  step(
    "the context meter reads {string}, with an estimate of the context",
    async (text: string) => {
      const { workbench } = world()
      await poll(() => workbench.usage?.context).toBe(text)
      await workbench.openContextMeter()
      await poll(() => workbench.contextMeter?.tokens).toBe("~34k")
    }
  )

  step("the context meter is absent", async () => {
    const { workbench } = world()
    await poll(() => workbench.sessionOpen).toBe(true)
    expect(workbench.usage?.context).toBeUndefined()
  })

  step("the Transcript reads {string} between them", async (text: string) => {
    const { transcript } = world().workbench
    await poll(() => transcript.compaction).toBe(text)
    expect(
      transcript.compactionBetween("src/cli/output.ts", "src/cli/flags.ts")
    ).toBe(true)
  })

  step("the Transcript reads {string} where it began", async (text: string) => {
    const { transcript } = world().workbench
    await poll(() => transcript.compaction).toBe(text)
  })

  step("Compact now is unavailable", () => {
    expect(world().workbench.contextMeter?.compactNow).toBe(false)
  })

  step(
    "the context meter reads {string} as a warning",
    async (text: string) => {
      await poll(() => world().workbench.usage).toMatchObject({
        context: text,
        warning: true,
      })
    }
  )

  step(
    "{word}'s row is marked {string}",
    async (agent: string, text: string) => {
      await poll(() =>
        document
          .querySelector(
            `[data-subagents-view] [data-subagent="${CSS.escape(agent)}"] [data-compactions]`
          )
          ?.textContent?.trim()
      ).toBe(text)
    }
  )
}
