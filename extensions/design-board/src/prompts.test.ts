import { describe, expect, it } from "vitest"

import { srcdocOf } from "./bridge.ts"
import {
  commentPrompt,
  directEdit,
  textEditPrompt,
  tweakVars,
} from "./prompts.ts"

const home = { id: "home", name: "Home" }
const h1 = { selector: "h1", tag: "h1", text: "Hello" }

describe("directEdit", () => {
  it("replaces text that is in the html once, escaped", () => {
    expect(directEdit("<h1>Hello</h1>", "Hello", "Hi & bye")).toEqual({
      oldText: "Hello",
      newText: "Hi &amp; bye",
    })
  })
  it("gives up on text that is not there once", () => {
    expect(directEdit("<p>a</p><p>a</p>", "a", "b")).toBeUndefined()
    expect(directEdit("<h1 id=t></h1>", "Hello", "Hi")).toBeUndefined()
  })
})

describe("the Prompts", () => {
  it("names a Design Comment's Artboard, element, id and words", () => {
    const text = commentPrompt(
      { id: "m1", text: "Shorter headline", element: h1 },
      home,
      "Pricing"
    )
    expect(text.startsWith('Design Comment on "Home"')).toBe(true)
    for (const part of ["`h1`", '"Hello"', "m1", "Shorter headline"])
      expect(text).toContain(part)
  })
  it("asks the Agent for a text edit the board couldn't apply", () => {
    const text = textEditPrompt(
      { before: "Hello", after: "Hi", element: h1 },
      home,
      "Pricing"
    )
    expect(text).toContain('After: "Hi"')
  })
})

describe("tweakVars", () => {
  it("gives a number its unit and a toggle 1 or 0", () => {
    expect(
      tweakVars({
        ...home,
        html: "",
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        tweaks: [
          { key: "gap", kind: "number", default: 8, unit: "px" },
          { key: "dark", kind: "toggle", default: false },
        ],
        values: { dark: true },
      })
    ).toEqual({ "--tweak-gap": "8px", "--tweak-dark": "1" })
  })
})

describe("srcdocOf", () => {
  it("puts the bridge first in the page's head", () => {
    const page = srcdocOf("<!doctype html><html><head><title>x</title>")
    expect(page.indexOf("<script>")).toBeLessThan(page.indexOf("<title>"))
    expect(page.indexOf("<head>")).toBeLessThan(page.indexOf("<script>"))
  })
})
