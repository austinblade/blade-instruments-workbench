import type { Event } from "@workbench/host-api"
import { expect, test } from "vitest"

import { reportOf } from "./report.ts"

const opened: Event = { type: "opened", project: "/tally" }
const brief: Event = { type: "prompted", text: "Map the importer" }
const said = (messageId: string, text: string): Event => ({
  type: "message_text",
  messageId,
  text,
})

test("there is no Report before the first Run settles", () => {
  expect(reportOf([opened])).toBeUndefined()
  expect(reportOf([opened, brief, said("m1", "Looking")])).toBeUndefined()
})

test("a Report is the last Message of the first Run", () => {
  const history: Event[] = [
    opened,
    brief,
    said("m1", "Looking at "),
    said("m1", "src."),
    said("m2", "The importer is "),
    said("m2", "in src/import.ts"),
    { type: "run_settled", at: 9 },
    { type: "prompted", text: "And the exporter?" },
    said("m3", "In src/export.ts"),
    { type: "run_settled" },
  ]
  expect(reportOf(history)).toEqual({
    text: "The importer is in src/import.ts",
    at: 9,
  })
})

test("a Run that didn't finish leaves its Report partial, saying why", () => {
  const ended = (settled: Event) =>
    reportOf([opened, brief, said("m1", "So far"), settled])
  expect(ended({ type: "run_settled", stopped: true })).toEqual({
    text: "So far",
    partial: "stopped",
  })
  expect(
    ended({ type: "run_settled", stopped: true, outOfTime: true })?.partial
  ).toBe("out_of_time")
  expect(ended({ type: "run_settled", interrupted: true })?.partial).toBe(
    "interrupted"
  )
  expect(reportOf([opened, brief, { type: "run_settled" }])).toEqual({
    text: "",
  })
})
