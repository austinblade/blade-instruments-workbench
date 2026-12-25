import type { Event } from "@workbench/host-api"
import { expect, test } from "vitest"

import { Session } from "./session.ts"

const after = (...events: Event[]) => {
  const session = new Session("s1", "/home/person/dev/tally", "e1", 100)
  for (const event of events) session.record(event)
  return session.summary().unread
}
const prompted: Event = { type: "prompted", text: "Add a --json flag" }

test("a Run that finishes on its own leaves the Session unread", () => {
  expect(after(prompted, { type: "run_settled" })).toBe(true)
})

test("a Run a person stopped, or a restart interrupted, leaves nothing unread", () => {
  expect(after(prompted, { type: "run_settled", stopped: true })).toBe(false)
  expect(after(prompted, { type: "run_settled", interrupted: true })).toBe(
    false
  )
})

test("reading a Session clears it, until its next Run finishes", () => {
  const settled: Event = { type: "run_settled" }
  expect(after(prompted, settled, { type: "read" })).toBe(false)
  expect(after(prompted, settled, { type: "read" }, prompted, settled)).toBe(
    true
  )
})

test("a stopped Run doesn't clear what an earlier one left unread", () => {
  expect(
    after(prompted, { type: "run_settled" }, prompted, {
      type: "run_settled",
      stopped: true,
    })
  ).toBe(true)
})

test("the Rail lists what a waiting Question asks, until it closes", () => {
  const session = new Session("s1", "/home/person/dev/tally", "e1", 100)
  const asked: Event = {
    type: "question_asked",
    question: { id: "q1", title: "Run rm -rf dist?", kind: "yes_no" },
  }
  session.record(prompted)
  session.record({ type: "run_started" })
  session.record(asked)
  expect(session.summary().question).toBe("Run rm -rf dist?")
  session.record({ type: "question_answered", questionId: "q1", answer: "No" })
  expect(session.summary().question).toBeNull()
})

test("Progress is in the conversation, told at the last Position kept, but not kept", () => {
  const session = new Session("s1", "/home/person/dev/tally", "e1", 100)
  session.record(prompted)
  session.record({
    type: "tool_call_started",
    toolCallId: "t1",
    name: "bash",
    target: "pnpm test",
  })
  const progress: Event = {
    type: "tool_call_output",
    toolCallId: "t1",
    output: "✓ export",
  }
  expect(session.pass(progress)).toEqual({
    sessionId: "s1",
    epoch: "e1",
    sequence: 2,
    event: progress,
  })
  expect(session.catchUp({ epoch: "e1", sequence: 0 })).toMatchObject({
    events: [{ sequence: 1 }, { sequence: 2 }],
  })
  expect(session.catchUp(undefined)).toMatchObject({
    conversation: { items: [{}, { output: "✓ export" }] },
  })
  expect(session.progress).toEqual([progress])
  session.record({ type: "tool_call_ended", toolCallId: "t1", failed: false })
  expect(session.progress).toEqual([])
})

test("a fork carries its parent's name until its own first Prompt names it", () => {
  const fork = new Session("s2", "/home/person/dev/tally", "e1", 100)
  fork.record({
    type: "opened",
    project: "/home/person/dev/tally",
    forkedFrom: "s1",
    name: "Fix the export flag",
  })
  expect(fork.name).toBe("Fix the export flag")
  fork.record(prompted)
  expect(fork.name).toBe("Add a --json flag")
})

test("a Suggested Prompt is Progress a replay carries, until the next Prompt", () => {
  const session = new Session("s1", "/home/person/dev/tally", "e1", 100)
  session.record(prompted)
  session.record({ type: "run_settled" })
  const suggested: Event = { type: "prompt_suggested", text: "commit this" }
  session.pass(suggested)
  expect(session.history).toHaveLength(2)
  expect(session.catchUp({ epoch: "e1", sequence: 2 })).toEqual({
    kind: "replay",
    events: [{ sessionId: "s1", epoch: "e1", sequence: 2, event: suggested }],
  })
  expect(session.catchUp(undefined)).toMatchObject({
    conversation: { suggested: "commit this" },
  })
  session.record({ type: "prompted", text: "run the tests" })
  expect(session.conversation.suggested).toBeUndefined()
  expect(session.catchUp({ epoch: "e1", sequence: 2 })).toMatchObject({
    events: [{ sequence: 3 }],
  })
})
