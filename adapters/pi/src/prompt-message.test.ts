import { expect, test } from "vitest"

import { piPrompt } from "./prompt-message.ts"

const base64 = (text: string) => Buffer.from(text).toString("base64")

test("an image goes to pi as an image, and a text file's text after the Prompt's", () => {
  expect(
    piPrompt("Match this order", [
      { name: "a.png", kind: "image", mimeType: "image/png", data: "iVBO" },
      {
        name: "expected.csv",
        kind: "text",
        mimeType: "text/csv",
        data: base64("date,amount"),
      },
    ])
  ).toEqual({
    message:
      'Match this order\n\n<file name="expected.csv">\ndate,amount\n</file>',
    images: [{ type: "image", data: "iVBO", mimeType: "image/png" }],
  })
})

test("a Prompt that carries nothing is just its text", () => {
  expect(piPrompt("Add a --json flag")).toEqual({
    message: "Add a --json flag",
  })
})

test("a Prompt of only a text file is the file", () => {
  expect(
    piPrompt("", [
      {
        name: "a.txt",
        kind: "text",
        mimeType: "text/plain",
        data: base64("x"),
      },
    ]).message
  ).toBe('<file name="a.txt">\nx\n</file>')
})
