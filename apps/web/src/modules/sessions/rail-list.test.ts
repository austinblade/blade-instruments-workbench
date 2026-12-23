import type { SessionSummary } from "@workbench/host-api"
import { expect, test } from "vitest"

import {
  byProject,
  byWorktree,
  listing,
  matches,
  pinned,
  railStatus,
  subagentCount,
  subagentsBySession,
  withoutSubagents,
} from "./rail-list"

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

test("a Worktree's Sessions are listed in its repository's Project, under its branch", () => {
  const worktree = { repository: "/dev/tally", branch: "wb/quiet-stone" }
  const sessions = [
    session("a", "/dev/tally", { activeAt: 1 }),
    session("b", "/dev/.worktrees/tally-wb-quiet-stone", {
      activeAt: 5,
      worktree,
    }),
  ]
  const [[path, inProject]] = byProject(sessions) as [
    [string, SessionSummary[]],
  ]
  expect(path).toBe("/dev/tally")
  const { own, worktrees } = byWorktree(inProject)
  expect(own.map((s) => s.id)).toEqual(["a"])
  expect(worktrees.map((w) => [w.branch, w.sessions.map((s) => s.id)])).toEqual(
    [["wb/quiet-stone", ["b"]]]
  )
})

test("filtering matches a Worktree's branch, and its repository's name", () => {
  const inWorktree = session("b", "/dev/.worktrees/tally-wb-quiet-stone", {
    worktree: { repository: "/dev/tally", branch: "wb/quiet-stone" },
  })
  expect(matches(inWorktree, "quiet")).toBe(true)
  expect(matches(inWorktree, "tally")).toBe(true)
  expect(matches(inWorktree, "csv")).toBe(false)
})

const subagent = (id: string, delegatedBy: string): SessionSummary =>
  session(id, "/dev/tally", {
    subagent: { delegatedBy, delegationId: "d1", brief: id, at: 0 },
  })

test("a Subagent is listed under the Session that delegated, not beside it", () => {
  const sessions = [
    session("parent", "/dev/tally"),
    subagent("scout", "parent"),
    subagent("researcher", "parent"),
    session("other", "/dev/tally"),
  ]
  expect(withoutSubagents(sessions).map((s) => s.id)).toEqual([
    "parent",
    "other",
  ])
  const by = subagentsBySession(sessions)
  expect(by.get("parent")?.map((s) => s.id)).toEqual(["scout", "researcher"])
  expect(by.has("other")).toBe(false)
})

test("a Subagent whose Session was deleted is listed as any Session", () => {
  const orphan = subagent("scout", "deleted")
  expect(withoutSubagents([orphan]).map((s) => s.id)).toEqual(["scout"])
})

test("a count of Subagents reads as one or many", () => {
  expect(subagentCount(1)).toBe("1 Subagent")
  expect(subagentCount(2)).toBe("2 Subagents")
})

test("a Session needs me while one of its Subagents waits on a Question", () => {
  expect(railStatus(session("a", "/dev/tally"))).toBe("idle")
  expect(
    railStatus(
      session("a", "/dev/tally", {
        status: "working",
        subagentQuestion: "Keep the old flag?",
      })
    )
  ).toBe("blocked")
})
