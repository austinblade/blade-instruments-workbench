import { expect, test } from "vitest"

import { Attention, type SessionSummary } from "./attention.ts"

const session = (more: Partial<SessionSummary> = {}): SessionSummary => ({
  id: "s1",
  project: "/home/person/dev/tally",
  name: "fix the importer",
  status: "working",
  pinned: false,
  archived: false,
  activeAt: 0,
  unread: false,
  question: null,
  ...more,
})
const asking = session({ status: "blocked", question: "Run rm -rf dist?" })
const finished = session({ status: "idle", unread: true })

test("what stood before Desktop watched is not news", () => {
  const attention = new Attention()
  expect(attention.hear([asking])).toEqual({ notices: [], waiting: 1 })
})

test("a Question asked is news, once", () => {
  const attention = new Attention()
  attention.hear([session()])
  expect(attention.hear([asking]).notices).toEqual([
    {
      sessionId: "s1",
      title: "fix the importer",
      body: "Asks: Run rm -rf dist?",
    },
  ])
  expect(attention.hear([asking]).notices).toEqual([])
})

test("a Run that finishes is news; a stopped one leaves nothing unread", () => {
  const attention = new Attention()
  attention.hear([session()])
  expect(attention.hear([finished]).notices).toEqual([
    { sessionId: "s1", title: "fix the importer", body: "Finished" },
  ])
  const stopped = new Attention()
  stopped.hear([session()])
  expect(stopped.hear([session({ status: "idle" })]).notices).toEqual([])
})

test("a new Session is news from its first change", () => {
  const attention = new Attention()
  attention.hear([])
  expect(attention.hear([{ ...finished, id: "s2" }]).notices).toEqual([
    { sessionId: "s2", title: "fix the importer", body: "Finished" },
  ])
})

test("it counts the Sessions waiting on a Question", () => {
  const attention = new Attention()
  const second = { ...asking, id: "s2" }
  expect(attention.hear([asking, second, finished]).waiting).toBe(2)
})
