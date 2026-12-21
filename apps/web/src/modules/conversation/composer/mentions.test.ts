import { expect, test } from "vitest"

import { mention, mentionAt } from "./mentions"

test("@ at the start of a word starts a mention, up to the caret", () => {
  expect(mentionAt("@exp", 4)).toEqual({ at: 0, query: "exp" })
  expect(mentionAt("Look at @src/ex", 15)).toEqual({ at: 8, query: "src/ex" })
  expect(mentionAt("Look at @", 9)).toEqual({ at: 8, query: "" })
  expect(mentionAt("line\n@exp", 9)).toEqual({ at: 5, query: "exp" })
})

test("@ inside a word, or a mention the caret has left, is just text", () => {
  expect(mentionAt("mail me@exp", 11)).toBeUndefined()
  expect(mentionAt("@exp then", 9)).toBeUndefined()
  expect(mentionAt("@exp", 2)).toEqual({ at: 0, query: "e" })
})

test("finishing a mention writes its path and a space, and the rest stays", () => {
  expect(mention("Look at @exp and that", 12, "src/export.ts")).toEqual({
    text: "Look at @src/export.ts  and that",
    caret: 23,
  })
})
