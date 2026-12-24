import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world, type World } from "../world.ts"
import { events, open, promptAndSettle, tokens } from "./context.ts"

/*
 * Steps for Keep the person's words at the `@host` Seam (adr/0014). When
 * the Fake Runtime's Agent compacts, it asks the Host what to keep word
 * for word, and records the answer in its Compaction (`kept`): the
 * Prompts, how many were left to the summaries, the summaries before it,
 * and the files read and changed. It summarises what it removed
 * (`summary`) as the Prompts it read since it last compacted.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** The Prompts each Scenario sent, in order. */
const sentBy = new WeakMap<World, string[]>()
const sent = () => {
  const w = world()
  if (!sentBy.has(w)) sentBy.set(w, [])
  return sentBy.get(w)!
}

async function prompt(text: string) {
  await promptAndSettle(text)
  sent().push(text)
}

const compactions = () =>
  world().runtime.compaction.compactions.filter(
    (c) => c.sessionId === world().session()
  )
const last = () => {
  const compaction = compactions().at(-1)
  if (!compaction) throw new Error("The Agent hasn't compacted")
  return compaction
}

/** A person compacts the idle Session, and it finishes. */
async function compact() {
  const w = world()
  const before = compactions().length
  await (await w.mine()).compact(w.session())
  await poll(() => compactions().length).toBe(before + 1)
}

/** A Prompt of exactly `tokens` tokens, at four characters a token. */
const sized = (label: string, size: number) =>
  label.padEnd(size * 4, ` ${label.toLowerCase()} detail`).slice(0, size * 4)

export const personsWordsSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "I prompted {string} and then {int} more Prompts",
    async (first: string, more: number) => {
      await open()
      await prompt(first)
      for (let n = 1; n <= more; n++) await prompt(`Now do step ${n}`)
    }
  )

  step("I steered a Run with {string}", async (text: string) => {
    const w = world()
    await open()
    w.runtime.willReply(["Done."], { pause: "before" })
    await (await w.mine()).prompt(w.session(), "Add a --json flag")
    await poll(() => w.runtime.waiting).toBe(true)
    await (await w.mine()).prompt(w.session(), text, "steer")
    w.runtime.letReply()
    await poll(async () => (await events()).at(-1)?.type).toBe("run_settled")
    // The Agent read it, as a steer.
    expect(
      w.runtime.received.some((r) => r.as === "steer" && r.text === text)
    ).toBe(true)
  })

  step("I prompted with a {word}-token log pasted in", async (size: string) => {
    await open()
    const log = `LOG-START ${sized("LOG", tokens(size))} LOG-END`
    await prompt(log)
  })

  step("a Session with a Context Budget of {word}", async (budget: string) => {
    await open()
    await (await world().mine()).setContextBudget(tokens(budget))
  })

  step(
    "I sent {int} Prompts of {int} tokens each",
    async (count: number, size: number) => {
      for (let n = 1; n <= count; n++) await prompt(sized(`Prompt ${n}:`, size))
    }
  )

  step("the Agent has compacted once", async () => {
    await open()
    await prompt("Port the parser")
    await compact()
    await prompt("Now port the printer")
  })

  step(
    "the Agent read {string} and changed {string}",
    async (read: string, changed: string) => {
      await open()
      world().runtime.willReply([
        { tool: "read", kind: "read", target: read, output: "…" },
        {
          tool: "edit",
          kind: "change",
          target: changed,
          change: { path: changed, patch: "@@ -1 +1 @@\n-a\n+b" },
        },
        "Done.",
      ])
      await prompt("Add a --json flag")
    }
  )

  // ---- When ----------------------------------------------------------------

  step("the Agent compacts", compact)
  step("it compacts", compact)
  step("it compacts again", compact)
  step("the Agent compacts twice", async () => {
    await compact()
    await compact()
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "its context still holds all {int} Prompts, word for word, in order",
    (count: number) => {
      expect(sent()).toHaveLength(count)
      for (const compaction of compactions())
        expect(compaction.kept.prompts).toEqual(sent())
    }
  )

  step("its context still holds {string}", (text: string) => {
    expect(last().kept.prompts).toContain(text)
  })

  step("its context holds the start and end of that Prompt", () => {
    const [kept] = last().kept.prompts
    expect(kept).toMatch(/^LOG-START /)
    expect(kept).toMatch(/ LOG-END$/)
    // No more than 2k tokens, and a short note.
    expect(kept!.length).toBeLessThanOrEqual(2_000 * 4 + 200)
  })

  step("says the middle was clipped", () => {
    expect(last().kept.prompts[0]).toMatch(/clipped/i)
  })

  step(
    "its context holds my first Prompt and my newest {int}, word for word",
    (newest: number) => {
      const all = sent()
      expect(last().kept.prompts).toEqual([all[0], ...all.slice(-newest)])
    }
  )

  step("says {int} Prompts between them are summarised", (count: number) => {
    expect(last().kept.summarised).toBe(count)
  })

  step("its context holds the first summary unchanged", async () => {
    const [first, second] = compactions()
    expect(first?.summary).toBeTruthy()
    expect(second?.kept.summaries).toEqual([first!.summary])
    // The Host took it from the Event Log, as the first Compaction said it.
    const said = (await events()).flatMap((e) =>
      e.type === "compacted" && e.summary ? [e.summary] : []
    )
    expect(said[0]).toBe(first!.summary)
  })

  step("after it, a summary of only what the second Compaction removed", () => {
    const [first, second] = compactions()
    expect(second?.summary).toContain("Now port the printer")
    expect(second?.summary).not.toContain("Port the parser")
    expect(first?.summary).toContain("Port the parser")
  })

  step("its context lists {string} as read", (path: string) => {
    expect(last().kept.read).toContain(path)
  })

  step("lists {string} as changed", (path: string) => {
    expect(last().kept.changed).toContain(path)
  })
}
