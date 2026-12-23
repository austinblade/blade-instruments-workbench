import type { Event } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for reading a Transcript, at the `@web` Seam: what the Agent wrote
 * and thought, as Events the Host sends, and the Transcript as a person
 * reads, copies and scrolls it.
 */

const poll = <T>(read: () => T, timeout = 3000) =>
  expect.poll(read, { timeout })

/** "\n" in a step's text, as Gherkin can't hold a newline in a string. */
const lines = (text: string) => text.replaceAll("\\n", "\n")

const said = (messageId: string, text: string): Event => ({
  type: "message_text",
  messageId,
  text,
})

const PROMPTED: Event[] = [
  { type: "prompted", text: "Add a --json flag" },
  { type: "run_started" },
]

/** A Session where `events` happened, open in the Workbench. */
async function sessionWhere(...events: Event[]) {
  const w = world()
  w.sessionId = w.host.openSession("~/dev/tally")
  w.host.happen(w.sessionId, ...events)
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
}

const replied = (text: string) =>
  sessionWhere(...PROMPTED, said("m1", text), { type: "run_settled" })

const fence = (language: string, code: string) =>
  `Here:\n\n\`\`\`${language}\n${code}\n\`\`\``

const thinks = (text: string, at = 0): Event => ({
  type: "thinking_text",
  thinkingId: "k1",
  text,
  at,
})

/** A Session long enough to scroll, where `then` happened last. */
async function long(...then: Event[]) {
  const earlier = Array.from({ length: 20 }, (_, i): Event[] => [
    ...PROMPTED,
    said(`old${i}`, "The rows are built once.\n\n".repeat(4)),
    { type: "run_settled" },
  ]).flat()
  await sessionWhere(...earlier, ...then)
  await poll(() => world().workbench.transcript.newestInView).toBe(true)
}

/** A Session long enough to scroll, whose Agent is writing. */
const longAndWriting = () => long(...PROMPTED, said("m1", "Writing"))

let more = 0
const writesMore = () => {
  const w = world()
  w.host.happen(w.sessionId!, said(`more${++more}`, "And more.\n\n".repeat(40)))
}

export const transcriptSteps: Steps = (step) => {
  const view = () => world().workbench.transcript

  // ---- Given ---------------------------------------------------------------

  step("a Session whose Agent replied:", (text: string) => replied(text))

  step("a Session whose Agent replied {string}", (text: string) =>
    replied(text)
  )

  step("a Session I prompted with {string}", (text: string) =>
    sessionWhere({ type: "prompted", text }, { type: "run_started" })
  )

  step("a Session whose Agent is writing {string}", (text: string) =>
    sessionWhere(...PROMPTED, said("m1", lines(text)))
  )

  step(
    "a Session whose Agent replied with a {string} code block {string}",
    (language: string, code: string) => replied(fence(language, code))
  )

  step("a Session whose Agent is thinking {string}", (text: string) =>
    sessionWhere(...PROMPTED, thinks(text))
  )

  step(
    "a Session whose Agent thought {string} and replied {string}",
    (thought: string, reply: string) =>
      sessionWhere(
        ...PROMPTED,
        thinks(thought),
        { type: "thinking_ended", thinkingId: "k1", at: 14_000 },
        said("m1", reply),
        { type: "run_settled" }
      )
  )

  step("a long Session whose Agent is writing", longAndWriting)

  step("I have scrolled up the Transcript", async () => {
    view().scrollUp()
    await poll(() => view().offersLatest).toBe(true)
  })

  // ---- When ----------------------------------------------------------------

  step("I have scrolled back through a long Transcript", async () => {
    await long()
    view().scrollUp()
    await poll(() => view().offersLatest).toBe(true)
  })

  step("I copy the code block", () => view().copyCode())

  step("I copy the Message", () => view().copyMessage())

  step(
    "{int} seconds later the Agent writes {string}",
    (seconds: number, text: string) => {
      const w = world()
      w.host.happen(
        w.sessionId!,
        { type: "thinking_ended", thinkingId: "k1", at: seconds * 1000 },
        said("m1", text)
      )
    }
  )

  // Before the Rail's "I open {string}" and the Question's "I choose
  // {string}", which would match these too (features.spec.ts).
  step('I open "Thought for {int}s"', (seconds: number) =>
    view().openThought(`Thought for ${seconds}s`)
  )

  step("the Agent writes more", writesMore)

  step("I scroll up the Transcript", () => view().scrollUp())

  step("I scroll down to the end of the Transcript", () => view().scrollDown())

  step("I send a Prompt", async () => {
    const { workbench } = world()
    await workbench.write("Now add a --csv flag")
    await workbench.press("{Enter}")
  })

  step('I choose "Latest"', () => view().chooseLatest())

  // ---- Then ----------------------------------------------------------------

  step("the Message has a heading {string}", async (text: string) => {
    await poll(() => view().headings).toContain(text)
  })

  step("the Message has a list of {int} items", async (count: number) => {
    await poll(() => view().lists).toEqual([count])
  })

  step(
    "the Message has a table with a row {string}, {string}",
    async (first: string, second: string) => {
      await poll(() => view().tableRows).toContainEqual([first, second])
    }
  )

  step("my Prompt reads {string}", async (text: string) => {
    await poll(() => view().prompt).toBe(text)
  })

  step("the Message reads {string}", async (text: string) => {
    await poll(() => view().messageText.trim()).toBe(text)
  })

  step("the Message has no image", () => {
    expect(view().images).toBe(0)
  })

  step("the Message has a code block {string}", async (code: string) => {
    await poll(() => view().code?.text.trim()).toBe(code)
  })

  step("the code block is labelled {string}", async (label: string) => {
    await poll(() => view().code?.label).toBe(label)
  })

  step("the code block is highlighted", async () => {
    await poll(() => view().code?.highlighted, 10_000).toBe(true)
  })

  step("the code block is not highlighted", async () => {
    // Long enough for a grammar it had to load.
    await new Promise((later) => setTimeout(later, 1000))
    expect(view().code?.highlighted).toBe(false)
  })

  step("the clipboard holds {string}", async (text: string) => {
    await poll(() => world().clipboard).toBe(text)
  })

  step("the code block's Copy reads {string}", async (label: string) => {
    await poll(() => view().code?.copy).toBe(label)
  })

  step("the Message's Copy reads {string}", async (label: string) => {
    await poll(() => view().messageCopy).toBe(label)
  })

  step("the Message has no Copy", async () => {
    await poll(() => view().messageText).toContain("Added")
    expect(view().messageCopy).toBeUndefined()
  })

  step(
    "the Transcript shows {string}, open, reading {string}",
    async (label: string, text: string) => {
      await poll(() => view().thought).toEqual({ label, open: true, text })
    }
  )

  // Thinking, or a Run of Tool Calls (tool-calls.ts), folded.
  step("the Transcript shows {string}, folded", async (label: string) => {
    const folded = () => {
      const thought = view().thought
      if (thought?.label === label) return !thought.open
      const run = world().workbench.toolCalls.run(label)
      return run && !run.open
    }
    await poll(folded).toBe(true)
  })

  // "It" is the Tool Call a Scenario last named, if any; else the thinking.
  step("it reads {string}", async (text: string) => {
    const it = world().it
    if (it)
      return poll(() => world().workbench.toolCalls.read(it)).toMatchObject({
        open: true,
        text: expect.stringContaining(lines(text)),
      })
    await poll(() => view().thought).toMatchObject({ open: true, text })
  })

  step("the newest of the Transcript is in view", async () => {
    await poll(() => view().newestInView).toBe(true)
  })

  step("the Transcript follows the newest again", async () => {
    await poll(() => view().offersLatest).toBe(false)
    await poll(() => view().newestInView).toBe(true)
  })

  step("the Transcript stays where I scrolled", async () => {
    await new Promise((later) => setTimeout(later, 300))
    expect(view().scrolled).toBe(0)
    expect(view().newestInView).toBe(false)
  })

  step("it offers {string}", async (label: string) => {
    expect(label).toBe("Latest")
    await poll(() => view().offersLatest).toBe(true)
  })

  step("it no longer offers {string}", async (label: string) => {
    expect(label).toBe("Latest")
    await poll(() => view().offersLatest).toBe(false)
  })
}
