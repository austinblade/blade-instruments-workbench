import type { JsonAgentSessionEvent } from "@earendil-works/pi-coding-agent"
import { expect, test } from "vitest"

import { Translation } from "./translate.ts"

/*
 * pi's tool events as the workbench's Tool Calls. The shapes are pi's, as
 * its docs/json.md and its built-in tools give them; the smoke checks them
 * against the pinned pi itself.
 */

const read = (...events: Record<string, unknown>[]) => {
  const translation = new Translation("s1", () => {})
  return events.flatMap((event) =>
    translation.read(event as unknown as JsonAgentSessionEvent)
  )
}
const start = (toolCallId: string, toolName: string, args: object) => ({
  type: "tool_execution_start",
  toolCallId,
  toolName,
  args,
})
const end = (toolCallId: string, result: object, isError = false) => ({
  type: "tool_execution_end",
  toolCallId,
  toolName: "",
  result,
  isError,
  durationMs: 3000,
})
const text = (text: string) => ({ content: [{ type: "text", text }] })

test("a command's output streams, and it ends with its exit code", () => {
  expect(
    read(
      start("t1", "bash", { command: "pnpm test" }),
      {
        type: "tool_execution_update",
        toolCallId: "t1",
        partialResult: { content: [], details: undefined },
      },
      {
        type: "tool_execution_update",
        toolCallId: "t1",
        partialResult: text("✓ export"),
      },
      end(
        "t1",
        { ...text("1 failed"), structuredContent: { exit_code: 1 } },
        true
      )
    )
  ).toEqual([
    {
      type: "tool_call_started",
      toolCallId: "t1",
      name: "bash",
      kind: "command",
      target: "pnpm test",
    },
    { type: "tool_call_output", toolCallId: "t1", output: "✓ export" },
    {
      type: "tool_call_ended",
      toolCallId: "t1",
      output: "1 failed",
      failed: true,
      change: undefined,
      exitCode: 1,
      took: 3000,
    },
  ])
})

test("an edit ends with its patch, and a write with every line added", () => {
  const patch = "@@ -12,3 +12,4 @@\n const rows\n-writeCsv(rows)\n+a\n+b\n }"
  const [, edited] = read(
    start("t1", "edit", { path: "src/export.ts", edits: [] }),
    end("t1", { ...text("Successfully replaced"), details: { patch } })
  )
  expect(edited).toMatchObject({
    change: { path: "src/export.ts", patch },
  })
  const [, wrote] = read(
    start("t2", "write", { path: "test/a.test.ts", content: "one\ntwo\n" }),
    end("t2", text("Successfully wrote"))
  )
  expect(wrote).toMatchObject({
    change: { path: "test/a.test.ts", patch: "@@ -0,0 +1,2 @@\n+one\n+two" },
  })
})

test("a failed edit has no change, only why it failed", () => {
  const [, failed] = read(
    start("t1", "edit", { path: "src/export.ts", edits: [] }),
    end("t1", { ...text("oldText not found"), details: { patch: "x" } }, true)
  )
  expect(failed).toMatchObject({ output: "oldText not found", failed: true })
  expect(failed).not.toHaveProperty("change.patch")
})

test("each of pi's tools is a kind of Tool Call; an extension's is another", () => {
  const kinds = ["read", "edit", "write", "bash", "grep", "find", "ls", "todo"]
    .map((name, i) => read(start(`t${i}`, name, {}))[0])
    .map((event) => (event as { kind: string }).kind)
  expect(kinds).toEqual([
    "read",
    "change",
    "change",
    "command",
    "search",
    "search",
    "search",
    "other",
  ])
})

test("a steer carrying a text file reads as what the person wrote, and comes back so", () => {
  const sent = 'Match this\n\n<file name="a.csv">\ndate\n</file>'
  const translation = new Translation("s1", () => {})
  translation.read({ type: "agent_start" } as JsonAgentSessionEvent)
  translation.steering("Match this", sent)
  translation.steering(
    "And that",
    'And that\n\n<file name="b.csv">\nx\n</file>'
  )
  const user = (content: string) =>
    ({
      type: "message_start",
      message: { role: "user", content: [{ type: "text", text: content }] },
    }) as unknown as JsonAgentSessionEvent
  expect(translation.read(user(sent))).toEqual([
    { type: "steered", text: "Match this" },
  ])
  expect(
    translation.tookBack(['And that\n\n<file name="b.csv">\nx\n</file>'])
  ).toEqual(["And that"])
})

test("a steer that names a Skill reads as what the person wrote, however pi echoes it", () => {
  const translation = new Translation("s1", () => {})
  translation.read({ type: "agent_start" } as JsonAgentSessionEvent)
  const read = '<skill name="tdd" location="/s">\nTest first.\n</skill>'
  translation.steering("/tdd add a flag", (m) => m === `${read}\n\nadd a flag`)
  translation.steering("/tdd and another", (m) => m === `${read}\n\nanother`)
  expect(
    translation.read({
      type: "message_start",
      message: {
        role: "user",
        content: [{ type: "text", text: `${read}\n\nadd a flag` }],
      },
    } as unknown as JsonAgentSessionEvent)
  ).toEqual([{ type: "steered", text: "/tdd add a flag" }])
  expect(translation.tookBack([`${read}\n\nanother`])).toEqual([
    "/tdd and another",
  ])
})
