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
