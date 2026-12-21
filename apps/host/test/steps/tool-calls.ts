import type { Tool } from "@workbench/agent-runtime/fake"
import { foldEvents, type ToolCallItem } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for seeing what the Agent did, at the `@host` Seam: its Tool Calls
 * as a following Client sees them while they run, and as the Session's
 * Event Log keeps them.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** "\n" in a step's text, as Gherkin can't hold a newline in a string. */
const lines = (text: string) => text.replaceAll("\\n", "\n")

/** A Session in which the Agent uses `tool`, followed by a Client of mine. */
async function using(tool: Tool) {
  const w = world()
  w.project("~/dev/tally")
  const mine = await w.mine()
  w.sessionId = await mine.open(w.path("~/dev/tally"))
  const attachment = await mine.attach(w.session())
  w.client = { attachment, heard: [] }
  w.runtime.willReply([tool, "Done."])
  await mine.prompt(w.session(), "Add a --json flag")
}

const settled = () =>
  poll(async () => (await world().listed())?.status).toBe("idle")

/** A command that has printed `printed` and holds, running, on the last. */
async function running(command: string, ...printed: string[]) {
  await using({
    tool: "bash",
    kind: "command",
    target: command,
    prints: printed,
    holds: true,
  })
  await poll(() => seen(command)?.output).toBe(printed.join("\n"))
}

/** The Tool Call on `target`, as my Client sees it now. */
const seen = (target: string) =>
  toolCall(world().client?.attachment.conversation.items, target)

/** The Tool Call on `target`, as the Session's Event Log keeps it. */
async function kept(target: string) {
  const events = (await world().eventLog()).map((logged) => logged.event)
  return { item: toolCall(foldEvents(events).items, target), events }
}

function toolCall(items: { kind: string }[] | undefined, target: string) {
  return items?.find(
    (item): item is ToolCallItem =>
      item.kind === "tool_call" && (item as ToolCallItem).target === target
  )
}

/** How a patch changes its file: "+2 −1". */
function stat(patch: string) {
  const body = patch.split("\n").filter((l) => !/^(@@|\+\+\+|---)/.test(l))
  const count = (sign: string) => body.filter((l) => l.startsWith(sign)).length
  return `+${count("+")} −${count("-")}`
}

export const toolCallSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "the Agent is running {string}, which has printed {string}",
    (command: string, printed: string) => running(command, printed)
  )

  step(
    "the Agent ran {string}, which printed {string} then {string}",
    async (command: string, first: string, then: string) => {
      await using({
        tool: "bash",
        kind: "command",
        target: command,
        prints: [first, then],
      })
      await settled()
    }
  )

  step(
    "the Agent ran {string}, which took {int} seconds",
    async (command: string, seconds: number) => {
      await using({
        tool: "bash",
        kind: "command",
        target: command,
        took: seconds * 1000,
      })
      await settled()
    }
  )

  step(
    "the Agent ran {string}, which failed with exit code {int}",
    async (command: string, exitCode: number) => {
      await using({
        tool: "bash",
        kind: "command",
        target: command,
        output: `Command exited with code ${exitCode}`,
        failed: true,
        exitCode,
      })
      await settled()
    }
  )

  step(
    "the Agent edited {string}, adding {int} lines and removing {int}",
    async (path: string, added: number, removed: number) => {
      const patch = [
        `@@ -12,${removed + 1} +12,${added + 1} @@`,
        " const rows = buildRows(entries)",
        ...Array.from({ length: removed }, (_, i) => `-old ${i}`),
        ...Array.from({ length: added }, (_, i) => `+new ${i}`),
      ].join("\n")
      await using({
        tool: "edit",
        kind: "change",
        target: path,
        change: { path, patch },
      })
      await settled()
    }
  )

  // ---- When ----------------------------------------------------------------

  step("it prints {string}", async (line: string) => {
    const w = world()
    w.runtime.print(line)
    await poll(() =>
      w.client?.attachment.conversation.items.some(
        (item) =>
          item.kind === "tool_call" && (item.output ?? "").endsWith(line)
      )
    ).toBe(true)
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the Session's Tool Call {string} is running, with output {string}",
    async (target: string, output: string) => {
      expect(seen(target)).toMatchObject({
        state: "running",
        output: lines(output),
      })
      // Progress is told, not kept: a Client replaying the Log won't have it.
      const { events } = await kept(target)
      expect(events.map((e) => e.type)).not.toContain("tool_call_output")
    }
  )

  step(
    "the Session's Tool Call {string} is done, with output {string}",
    async (target: string, output: string) => {
      const { item, events } = await kept(target)
      expect(item).toMatchObject({ state: "done", output: lines(output) })
      // Only the end is kept, not what it printed on the way.
      expect(events.map((e) => e.type)).not.toContain("tool_call_output")
    }
  )

  step(
    "the Session's Tool Call {string} is stopped, with output {string}",
    async (target: string, output: string) => {
      const { item } = await kept(target)
      expect(item).toMatchObject({ state: "stopped", output: lines(output) })
    }
  )

  step(
    "the Session's Tool Call {string} took {int} seconds",
    async (target: string, seconds: number) => {
      const { item } = await kept(target)
      expect(item?.took).toBe(seconds * 1000)
      // When it started and ended, by the Host's clock.
      expect(item?.startedAt).toBeTypeOf("number")
      expect(item?.endedAt).toBeGreaterThanOrEqual(item!.startedAt!)
    }
  )

  step(
    "the Session's Tool Call {string} failed with exit code {int}",
    async (target: string, exitCode: number) => {
      const { item } = await kept(target)
      expect(item).toMatchObject({ state: "failed", exitCode })
    }
  )

  step(
    "the Session's Tool Call {string} changed {string} by {string}",
    async (target: string, path: string, by: string) => {
      const { item } = await kept(target)
      expect(item?.change?.path).toBe(path)
      expect(stat(item?.change?.patch ?? "")).toBe(by)
    }
  )
}
