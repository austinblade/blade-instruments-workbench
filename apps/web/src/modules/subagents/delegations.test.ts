import type { SessionSummary, SubagentSummary } from "@workbench/host-api"
import { expect, test } from "vitest"

import {
  costText,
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
  expect(usageOf([used(), used(5)])).toEqual({ tokens: 5, cost: undefined })
})
