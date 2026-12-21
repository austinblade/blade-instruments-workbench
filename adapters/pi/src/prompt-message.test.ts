import { expect, test } from "vitest"

import { echoes, piPrompt } from "./prompt-message.ts"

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

const skills = [{ name: "tdd" }]

test("a Prompt that names a Skill asks pi to follow it, with the rest", () => {
  expect(piPrompt("/tdd add a --json flag", [], skills)).toEqual({
    message: "/skill:tdd add a --json flag",
  })
  expect(piPrompt("/tdd", [], skills).message).toBe("/skill:tdd")
})

test("a Skill's text files follow its name after a space, as pi parses it", () => {
  const file = {
    name: "a.txt",
    kind: "text" as const,
    mimeType: "text/plain",
    data: base64("x"),
  }
  expect(piPrompt("/tdd", [file], skills).message).toBe(
    '/skill:tdd <file name="a.txt">\nx\n</file>'
  )
  expect(piPrompt("/tdd go", [file], skills).message).toBe(
    '/skill:tdd go\n\n<file name="a.txt">\nx\n</file>'
  )
})

test("a / that names no Skill goes to pi as written", () => {
  for (const text of ["/usr/bin has no git", "/tddx go", "Look in src/"])
    expect(piPrompt(text, [], skills).message).toBe(text)
  expect(piPrompt("/tdd go").message).toBe("/tdd go")
})

/** How pi gives back `/skill:tdd …` once it has read the Skill. */
const expanded = (rest: string) =>
  `<skill name="tdd" location="/s/tdd/SKILL.md">\nReferences are relative to /s/tdd.\n\nWrite the test first.\n</skill>${rest ? `\n\n${rest}` : ""}`

test("pi's message echoes a Skill's steer as sent, or with the Skill read", () => {
  const is = echoes("/skill:tdd add a flag")
  expect(is("/skill:tdd add a flag")).toBe(true)
  expect(is(expanded("add a flag"))).toBe(true)
  expect(is(expanded("add a different flag"))).toBe(false)
  expect(is(expanded(""))).toBe(false)
  expect(echoes("/skill:tdd")(expanded(""))).toBe(true)
  expect(echoes("/skill:review go")(expanded("go"))).toBe(false)
})

test("any other message echoes only itself", () => {
  const is = echoes("/usr/bin has no git")
  expect(is("/usr/bin has no git")).toBe(true)
  expect(is(expanded("/usr/bin has no git"))).toBe(false)
})
