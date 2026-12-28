import { expect, test } from "vitest"

import { titleOf } from "./session-title.ts"

test("a Title is the reply's first line, without quotes, label or full stop", () => {
  expect(titleOf("Export as JSON")).toBe("Export as JSON")
  expect(titleOf('"Export as JSON."\nIt adds a flag')).toBe("Export as JSON")
  expect(titleOf("Title: Export as JSON.")).toBe("Export as JSON")
})

test("nothing, a refusal or a paragraph is no Title", () => {
  expect(titleOf("")).toBeUndefined()
  expect(titleOf("Nothing.")).toBeUndefined()
  expect(titleOf("...")).toBeUndefined()
  expect(titleOf("x".repeat(81))).toBeUndefined()
})
