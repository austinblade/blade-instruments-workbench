import type { SessionSummary } from "@workbench/host-api"
import { expect, test } from "vitest"

import { byProject, listing, matches, pinned } from "./rail-list"

const session = (
  id: string,
  project: string,
  more: Partial<SessionSummary> = {}
): SessionSummary => ({
  id,
  project,
  name: id,
  status: "idle",
  pinned: false,
  archived: false,
  activeAt: 0,
  unread: false,
  question: null,
  ...more,
})

test("Sessions are listed under their Project, most recently active first", () => {
  const sessions = [
    session("a", "/dev/tally", { activeAt: 3 }),
    session("b", "/dev/scratch", { activeAt: 1 }),
    session("c", "/dev/tally", { activeAt: 9 }),
    session("d", "/dev/tally", { activeAt: 5 }),
  ]
  expect(
    byProject(sessions).map(([path, inProject]) => [
      path,
      inProject.map((s) => s.id),
    ])
  ).toEqual([
    ["/dev/tally", ["c", "d", "a"]],
    ["/dev/scratch", ["b"]],
  ])
})

test("among Sessions active at the same time, the later opened comes first", () => {
  const sessions = [session("a", "/dev/tally"), session("b", "/dev/tally")]
  expect(byProject(sessions)[0]![1].map((s) => s.id)).toEqual(["b", "a"])
})

test("an archived Session is not pinned, whatever it says", () => {
  const sessions = [
    session("a", "/dev/tally", { pinned: true }),
    session("b", "/dev/tally", { pinned: true, archived: true }),
  ]
  expect(pinned(sessions).map((s) => s.id)).toEqual(["a"])
})

test("a filter matches a Session's name or its Project's, in any case", () => {
  expect(matches(session("Fix the CSV importer", "/dev/tally"), "csv")).toBe(
    true
  )
  expect(matches(session("tidy notes", "/dev/csv-tools"), "CSV")).toBe(true)
  expect(matches(session("tidy notes", "/dev/tally"), "csv")).toBe(false)
})

test("archived Sessions are listed only while filtering", () => {
  const sessions = [
    session("csv a", "/dev/tally"),
    session("csv b", "/dev/tally", { archived: true }),
  ]
  expect(listing(sessions, null)).toEqual({
    listed: [sessions[0]],
    archived: [],
  })
  expect(listing(sessions, "csv")).toEqual({
    listed: [sessions[0]],
    archived: [sessions[1]],
  })
})
