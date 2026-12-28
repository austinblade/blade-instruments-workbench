import { expect, test } from "vitest"

import { endedWell } from "./beside.ts"
import { guessOf } from "./suggested-prompt.ts"

test("a guess is the reply's first line, without quotes", () => {
  expect(guessOf("commit this")).toBe("commit this")
  expect(guessOf('  "run the tests"\nbecause they changed')).toBe(
    "run the tests"
  )
  expect(guessOf("`go ahead`")).toBe("go ahead")
})

test("nothing, a refusal or a paragraph is no guess", () => {
  expect(guessOf("")).toBeUndefined()
  expect(guessOf("   \n")).toBeUndefined()
  expect(guessOf("Nothing.")).toBeUndefined()
  expect(guessOf("none")).toBeUndefined()
  expect(guessOf("N/A")).toBeUndefined()
  expect(guessOf("x".repeat(121))).toBeUndefined()
})

test("only a conversation whose last reply ended well is guessed at", () => {
  const asked = { role: "user", content: "Add a --json flag" }
  expect(
    endedWell([asked, { role: "assistant", stopReason: "stop", content: [] }])
  ).toBe(true)
  expect(
    endedWell([asked, { role: "assistant", stopReason: "error", content: [] }])
  ).toBe(false)
  expect(endedWell([asked, { role: "assistant", stopReason: "aborted" }])).toBe(
    false
  )
  expect(endedWell([asked])).toBe(false)
})
