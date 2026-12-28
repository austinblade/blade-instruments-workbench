import { expect, test } from "vitest"

import { keyPress } from "./keys.ts"

test("named keys, their aliases and modifiers", () => {
  expect(keyPress("Enter")).toMatchObject({ key: "Enter", text: "\r" })
  expect(keyPress("Esc")).toMatchObject({ key: "Escape", modifiers: 0 })
  expect(keyPress("Shift+Tab")).toMatchObject({ key: "Tab", modifiers: 8 })
  expect(keyPress("Ctrl+a")).toMatchObject({
    code: "KeyA",
    modifiers: 2,
    commands: ["selectAll"],
  })
})

test("a character types itself, unless it's a shortcut", () => {
  expect(keyPress("x")).toMatchObject({ code: "KeyX", text: "x" })
  expect(keyPress("+")).toMatchObject({ key: "+", text: "+" })
  expect(keyPress("Space")).toMatchObject({ key: " ", code: "Space" })
  expect(keyPress("Meta+k")).not.toHaveProperty("text")
})

test("what names no key is refused", () => {
  expect(keyPress("Banana")).toBeUndefined()
  expect(keyPress("Hyper+a")).toBeUndefined()
})
