import type { Event, ToolKind } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"
import { openDesignCard } from "./design-board-library"

/*
 * Steps for seeing what the Agent did, at the `@web` Seam: its Tool Calls
 * as Events the Host sends, and the Transcript as a person reads, opens
 * and copies them.
 */

const poll = <T>(read: () => T, timeout = 3000) =>
  expect.poll(read, { timeout })

/** "\n" in a step's text, as Gherkin can't hold a newline in a string. */
const lines = (text: string) => text.replaceAll("\\n", "\n")

let ids = 0

/** A Tool Call: it starts, then `ends`, unless it is still going. */
function call(
  name: string,
  kind: ToolKind,
  target: string,
  ends?: Omit<
    Extract<Event, { type: "tool_call_ended" }>,
    "type" | "toolCallId"
  >
): Event[] {
  const toolCallId = `t${++ids}`
  world().it = target
  const started: Event = {
    type: "tool_call_started",
    toolCallId,
    name,
    kind,
    target,
  }
  return ends
    ? [started, { type: "tool_call_ended", toolCallId, ...ends }]
    : [started]
}

const read = (path: string, output = "") =>
  call("read", "read", path, { output, failed: false })
const searched = (pattern: string) =>
  call("grep", "search", pattern, { output: "src/export.ts", failed: false })
const ran = (command: string, output: string) =>
  call("bash", "command", command, { output, failed: false })
const failed = (command: string, exitCode: number, output: string) =>
  call("bash", "command", command, { output, failed: true, exitCode })
const edited = (path: string, patch: string) =>
  call("edit", "change", path, {
    output: `Successfully replaced 1 block(s) in ${path}.`,
    failed: false,
    change: { path, patch },
  })

/** A Session whose Agent did `events`, open in the Workbench. */
async function sessionWhere(events: Event[], settled = true) {
  const w = world()
  w.sessionId = w.host.openSession("~/dev/tally")
  w.host.happen(
    w.sessionId,
    { type: "prompted", text: "Add a --json flag" },
    { type: "run_started" },
    ...events,
    ...(settled ? [{ type: "run_settled" } as const] : [])
  )
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
}

/** The Tool Call on `target`, as it reads; "it" from now on. */
const toolCall = (target: string) => {
  world().it = target
  return world().workbench.toolCalls.read(target)
}

export const toolCallSteps: Steps = (step) => {
  const view = () => world().workbench.toolCalls

  // ---- Given ---------------------------------------------------------------

  step(
    "a Session whose Agent is running {string}, which has printed {int} lines",
    async (command: string, count: number) => {
      const [started] = call("bash", "command", command)
      const output = Array.from({ length: count }, (_, i) => `line ${i + 1}`)
      await sessionWhere(
        [
          started!,
          {
            type: "tool_call_output",
            toolCallId: `t${ids}`,
            output: output.join("\n"),
          },
        ],
        false
      )
    }
  )

  step(
    "a Session whose Agent ran {string}, which printed {string}",
    (command: string, output: string) => sessionWhere(ran(command, output))
  )

  step(
    "a Session whose Agent ran {string}, which failed with exit code {int}, printing {string}",
    (command: string, exitCode: number, output: string) =>
      sessionWhere(failed(command, exitCode, output))
  )

  step(
    "a Session whose Agent edited {string}:",
    (path: string, patch: string) => sessionWhere(edited(path, patch))
  )

  step(
    "a Session whose Agent wrote {string} with {int} lines",
    (path: string, count: number) => {
      const lines = Array.from(
        { length: count },
        (_, i) => `+const a${i} = ${i}`
      )
      return sessionWhere(
        call("write", "change", path, {
          output: `Successfully wrote to ${path}`,
          failed: false,
          change: {
            path,
            patch: [`@@ -0,0 +1,${count} @@`, ...lines].join("\n"),
          },
        })
      )
    }
  )

  step(
    "a Session whose Agent's edit of {string} failed with {string}",
    (path: string, why: string) =>
      sessionWhere(call("edit", "change", path, { output: why, failed: true }))
  )

  step(
    "a Session whose Agent read {string}, getting {string}",
    (path: string, output: string) => sessionWhere(read(path, output))
  )

  step(
    "a Session whose Agent read {string}, searched {string}, read {string} and read {string}",
    (first: string, pattern: string, second: string, third: string) =>
      sessionWhere([
        ...read(first),
        ...searched(pattern),
        ...read(second),
        ...read(third),
      ])
  )

  step(
    "a Session whose Agent read {string}, then ran {string}, which failed with exit code {int}",
    (path: string, command: string, exitCode: number) =>
      sessionWhere([...read(path), ...failed(command, exitCode, "1 failed")])
  )

  step(
    "a Session whose Agent read {string}, read {string}, edited {string} and read {string}",
    (first: string, second: string, path: string, third: string) =>
      sessionWhere([
        ...read(first),
        ...read(second),
        ...edited(path, "@@ -1,1 +1,1 @@\n-a\n+b"),
        ...read(third),
      ])
  )

  step(
    "a Session whose Agent read {string}, then replied {string}",
    (path: string, reply: string) =>
      sessionWhere([
        ...read(path),
        { type: "message_text", messageId: "m1", text: reply },
      ])
  )

  step(
    "a Session whose Agent read {string} and {string}, and is running {string}",
    (first: string, second: string, command: string) =>
      sessionWhere(
        [...read(first), ...read(second), ...call("bash", "command", command)],
        false
      )
  )

  step(
    "a Session whose Agent used {string} on {string}, which returned {string}",
    (tool: string, target: string, output: string) =>
      sessionWhere(call(tool, "other", target, { output, failed: false }))
  )

  // ---- When ----------------------------------------------------------------

  step("I open the Tool Call {string}", async (target: string) => {
    toolCall(target)
    await view().open(target)
  })

  step("I choose the Tool Call's Copy", () => view().copy(world().it!))

  // After the thinking's 'I open "Thought for {int}s"' (transcript.ts) and
  // before the Rail's "I open {string}" (listing.ts), which match this too:
  // a Run of Tool Calls in the Transcript, else a shelf in the Rail.
  step("I open {string}", async (label: string) => {
    const w = world()
    // Or a Design in the Design Board's library (design-board.ts).
    if (view().hasRun(label)) await view().openRun(label)
    else if (!(await openDesignCard(label)))
      await w.workbench.rail.openShelf(label)
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the Tool Call {string} is open, showing line {int}",
    async (target: string, line: number) => {
      await poll(() => toolCall(target)).toMatchObject({ open: true })
      await poll(() => view().showsNewest(target, `line ${line}`)).toBe(true)
    }
  )

  step("the Tool Call {string} is folded", async (target: string) => {
    await poll(() => toolCall(target)).toMatchObject({ open: false })
  })

  step(
    "the Tool Call {string} is open, reading {string}",
    async (target: string, text: string) => {
      await poll(() => toolCall(target)).toMatchObject({
        open: true,
        text: expect.stringContaining(lines(text)),
      })
    }
  )

  // "it": the Tool Call a Scenario last named, or else what Settings shows.
  step("it says {string}", async (text: string) => {
    const { it, workbench } = world()
    if (it) await poll(() => toolCall(it)?.line).toContain(text)
    else await poll(() => workbench.settings.sectionText).toContain(text)
  })

  step(
    "the Tool Call {string} says {string}",
    async (target: string, stat: string) => {
      await poll(() => toolCall(target)?.stat).toBe(stat)
    }
  )

  step(
    "its diff removes line {int} {string}",
    async (line: number, text: string) => {
      await poll(() => view().diff(world().it!)).toContainEqual({
        sign: "-",
        line,
        text: expect.stringMatching(new RegExp(`^\\s*${escape(text)}$`)),
      })
    }
  )

  step(
    "its diff adds line {int} {string}",
    async (line: number, text: string) => {
      await poll(() => view().diff(world().it!)).toContainEqual({
        sign: "+",
        line,
        text: expect.stringMatching(new RegExp(`^\\s*${escape(text)}$`)),
      })
    }
  )

  step(
    "its diff adds lines {int} to {int}",
    async (from: number, to: number) => {
      const added = () =>
        view()
          .diff(world().it!)
          .filter((row) => row.sign === "+")
          .map((row) => row.line)
      await poll(added).toEqual(
        Array.from({ length: to - from + 1 }, (_, i) => from + i)
      )
    }
  )

  step("it has no diff", () => {
    expect(toolCall(world().it!)?.hasDiff).toBe(false)
  })

  step(
    "it shows {string}, highlighted as {string}",
    async (text: string, language: string) => {
      await poll(() => toolCall(world().it!)).toMatchObject({
        open: true,
        text,
        code: { language, highlighted: "true" },
      })
    }
  )

  step(
    "it lists {string}, {string}, {string} and {string}",
    async (...targets: string[]) => {
      const caption = (
        view().shown.find((s) => typeof s === "object") as {
          run: string
        }
      ).run
      await poll(() => view().listed(caption)).toEqual(targets)
    }
  )

  step(
    "the Transcript shows {string}, then the edit of {string}, then the read of {string}",
    async (caption: string, edit: string, path: string) => {
      await poll(() => view().shown.slice(1)).toEqual([
        { run: caption, open: false },
        `edit ${edit}`,
        `read ${path}`,
      ])
    }
  )

  step(
    "the Transcript shows the read of {string}, then the Message",
    async (path: string) => {
      await poll(() => view().shown.slice(1)).toEqual([
        `read ${path}`,
        "message",
      ])
    }
  )

  step("under it the Tool Call {string}, running", async (target: string) => {
    const caption = (
      view().shown.find((s) => typeof s === "object") as {
        run: string
      }
    ).run
    await poll(() => view().going(caption)).toEqual([
      { target, state: "running" },
    ])
  })
}

/** `text` matched as it is, in a regular expression. */
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
