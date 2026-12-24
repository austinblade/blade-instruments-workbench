import type { Event } from "@workbench/host-api"
import { expect, test } from "vitest"

import { clipped, keptOf } from "./kept.ts"

const prompted = (text: string): Event => ({ type: "prompted", text })
const tool = (kind: "read" | "change" | "search", target: string): Event => ({
  type: "tool_call_started",
  toolCallId: target,
  name: kind,
  kind,
  target,
})

test("a Prompt within 2k tokens is kept as it is", () => {
  const text = "x".repeat(8_000)
  expect(clipped(text)).toBe(text)
})

test("a longer Prompt keeps its start and end within 2k tokens", () => {
  const text = `START${"x".repeat(40_000)}END`
  const kept = clipped(text)
  expect(kept.startsWith("START")).toBe(true)
  expect(kept.endsWith("END")).toBe(true)
  expect(kept).toMatch(/about \d+ tokens clipped/)
  expect(kept.length).toBeLessThanOrEqual(8_000)
})

test("Steers are kept in order among the Prompts", () => {
  const kept = keptOf(
    [prompted("Add --json"), { type: "steered", text: "Call it --format" }],
    400_000
  )
  expect(kept.prompts).toEqual(["Add --json", "Call it --format"])
})

test("the first Prompt is kept even when it alone passes the cap", () => {
  const first = "a".repeat(8_000)
  const kept = keptOf([prompted(first), prompted("b".repeat(8_000))], 8_000)
  expect(kept.prompts).toEqual([first])
  expect(kept.summarised).toBe(1)
})

test("summaries come from Compactions that made one, in order", () => {
  const kept = keptOf(
    [
      { type: "compacted", reason: "budget", summary: "one" },
      { type: "compacted", reason: "budget", failed: true },
      { type: "compacted", reason: "asked", summary: "two" },
    ],
    400_000
  )
  expect(kept.summaries).toEqual(["one", "two"])
})

test("files are listed once each, and searches aren't files", () => {
  const kept = keptOf(
    [tool("read", "a.ts"), tool("read", "a.ts"), tool("search", "export")],
    400_000
  )
  expect(kept.read).toEqual(["a.ts"])
  expect(kept.changed).toEqual([])
})
