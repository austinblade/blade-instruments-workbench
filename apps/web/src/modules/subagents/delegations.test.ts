import type { SessionSummary, SubagentSummary } from "@workbench/host-api"
import { expect, test } from "vitest"

import {
  costText,
  delegationProgress,
  delegationsOf,
  partialText,
  ranFor,
  tokensText,
  usageOf,
} from "./delegations"

const subagent = (
  id: string,
  delegationId: string,
  at: number,
  delegatedBy = "parent"
): SessionSummary => ({
  id,
  project: "/dev/tally",
  name: id,
  status: "working",
  pinned: false,
  archived: false,
  activeAt: 0,
  unread: false,
  question: null,
  subagent: { delegatedBy, delegationId, brief: id, at },
})

test("a Session's Subagents are grouped under each Delegation, the first first", () => {
  const sessions = [
    subagent("worker", "later", 5000),
    subagent("scout", "first", 1000),
    subagent("elsewhere", "other", 0, "another"),
    subagent("researcher", "first", 1000),
  ]
  expect(
    delegationsOf(sessions, "parent").map((d) => [
      d.id,
      d.subagents.map((s) => s.id),
    ])
  ).toEqual([
    ["first", ["scout", "researcher"]],
    ["later", ["worker"]],
  ])
})

test("a Delegation's Subagents are in the order it delegated them, however listed", () => {
  const placed = (id: string, order: number) => {
    const s = subagent(id, "d", 1000)
    return { ...s, subagent: { ...s.subagent!, order } }
  }
  const [only] = delegationsOf(
    [placed("worker", 2), placed("scout", 0), placed("researcher", 1)],
    "parent"
  )
  expect(only!.subagents.map((s) => s.id)).toEqual([
    "scout",
    "researcher",
    "worker",
  ])
})

test("a Subagent has run until its Report, or until now", () => {
  const working: SubagentSummary = {
    delegatedBy: "parent",
    delegationId: "d",
    brief: "",
    at: 0,
  }
  expect(ranFor(working, 12_400)).toBe("12s")
  expect(ranFor(working, 72_000)).toBe("1m 12s")
  expect(ranFor(working, 3_780_000)).toBe("1h 3m")
  const settled = { ...working, report: { excerpt: "", at: 30_000 } }
  expect(ranFor(settled, 99_000_000)).toBe("30s")
})

test("a partial Report says why", () => {
  expect(partialText("out_of_time")).toBe("partial · out of time")
  expect(partialText("stopped")).toBe("partial · stopped")
})

test("tokens read as a row has room for them", () => {
  expect([950, 38_400, 140_000, 1_240_000].map(tokensText)).toEqual([
    "950",
    "38k",
    "140k",
    "1.2M",
  ])
  expect(costText(0.3)).toBe("$0.30")
})

test("Usage is summed from what is known, and unknown is never zero", () => {
  const used = (tokens?: number, cost?: number) => ({
    ...subagent("s", "d", 0),
    ...((tokens !== undefined || cost !== undefined) && {
      usage: {
        ...(tokens !== undefined && { tokens }),
        ...(cost !== undefined && { cost }),
      },
    }),
  })
  const total = usageOf([used(38_000, 0.03), used(102_000, 0.27), used()])
  expect(total.tokens).toBe(140_000)
  expect(total.cost).toBeCloseTo(0.3)
  expect(usageOf([used(), used(5)])).toEqual({
    tokens: 5,
    cost: undefined,
    unknown: 1,
  })
})

test("token counts round before they change unit, and drop a bare .0", () => {
  expect([999_499, 999_500, 1_000_000, 1_050_000].map(tokensText)).toEqual([
    "999k",
    "1M",
    "1M",
    "1.1M",
  ])
})

test("a cost under a cent never reads as free", () => {
  expect([0, 0.004, 0.005, 12.5].map(costText)).toEqual([
    "$0.00",
    "<$0.01",
    "$0.01",
    "$12.50",
  ])
})

test("Usage says how many Subagents haven't said theirs", () => {
  const known = { ...subagent("a", "d", 0), usage: { tokens: 5, cost: 1 } }
  expect(usageOf([known, subagent("b", "d", 0)]).unknown).toBe(1)
  expect(usageOf([known]).unknown).toBe(0)
})

test("a Delegation's progress counts deleted Subagents apart, and agrees in number", () => {
  const settled = (id: string) => ({
    ...subagent(id, "d", 0),
    status: "idle" as const,
    subagent: {
      ...subagent(id, "d", 0).subagent!,
      report: { at: 1, excerpt: "" },
    },
  })
  const blocked = { ...subagent("b", "d", 0), status: "blocked" as const }
  expect(delegationProgress([undefined, undefined, undefined])).toBe(
    "3 deleted"
  )
  expect(delegationProgress([settled("a"), undefined, blocked])).toBe(
    "1 of 2 reported · 1 deleted · 1 needs you"
  )
  expect(delegationProgress([blocked, blocked])).toBe(
    "0 of 2 reported · 2 need you"
  )
  expect(delegationProgress([settled("a"), settled("c")])).toBe("2 reported")
})
