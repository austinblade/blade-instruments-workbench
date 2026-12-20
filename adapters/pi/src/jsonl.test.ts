import { expect, test } from "vitest"

import { LineSplitter, frame } from "./jsonl.ts"

const bytes = (text: string) => new TextEncoder().encode(text)

test("a record split across chunks, even inside a character, is one line", () => {
  const split = new LineSplitter()
  const whole = bytes(`${JSON.stringify({ text: "café ☕" })}\n`)
  const lines = [...whole].flatMap((byte) => split.push(Uint8Array.of(byte)))
  expect(lines.map((line) => JSON.parse(line))).toEqual([{ text: "café ☕" }])
})

test("U+2028 and U+2029 inside a record don't split it", () => {
  const split = new LineSplitter()
  const record = { text: "one\u2028two\u2029three" }
  expect(frame(record)).toContain("\u2028")
  expect(split.push(bytes(frame(record))).map((l) => JSON.parse(l))).toEqual([
    record,
  ])
})

test("CRLF is accepted, and a line waits for its LF", () => {
  const split = new LineSplitter()
  expect(split.push(bytes('{"a":1}\r\n{"b":'))).toEqual(['{"a":1}'])
  expect(split.push(bytes("2}\n"))).toEqual(['{"b":2}'])
})
