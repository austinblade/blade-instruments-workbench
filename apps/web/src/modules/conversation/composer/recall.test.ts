import type { ConversationItem } from "@workbench/host-api"
import { describe, expect, it } from "vitest"

import { recallable, step } from "./recall"

const prompt = (text: string, ...names: string[]): ConversationItem => ({
  kind: "prompt",
  text,
  ...(names.length && {
    attachments: names.map((name, i) => ({
      id: `${text}-${i}`,
      name,
      kind: "image" as const,
      mimeType: "image/png",
      size: 4,
    })),
  }),
})
const message: ConversationItem = { kind: "message", id: "m", text: "Done." }
const texts = (items: ConversationItem[]) =>
  recallable(items).map((p) => p.text)

describe("recallable", () => {
  it("is the Prompts alone, newest first", () => {
    expect(texts([prompt("one"), message, prompt("two"), message])).toEqual([
      "two",
      "one",
    ])
  })

  it("counts a steer as a Prompt", () => {
    expect(
      texts([prompt("one"), { kind: "prompt", text: "two", steered: true }])
    ).toEqual(["two", "one"])
  })

  it("keeps the same Prompt twice in a row once", () => {
    expect(
      texts([prompt("go"), prompt("go"), prompt("on"), prompt("go")])
    ).toEqual(["go", "on", "go"])
  })

  it("keeps the same words carrying something else apart", () => {
    expect(texts([prompt("look", "a.png"), prompt("look", "b.png")])).toEqual([
      "look",
      "look",
    ])
    expect(texts([prompt("look", "a.png"), prompt("look", "a.png")])).toEqual([
      "look",
    ])
  })

  it("brings back what a Prompt carried", () => {
    expect(recallable([prompt("look", "a.png")])[0]!.attachments).toEqual([
      expect.objectContaining({ name: "a.png" }),
    ])
  })
})

describe("step", () => {
  it("goes back with ↑ and forward with ↓", () => {
    expect(step(-1, "ArrowUp", 3)).toBe(0)
    expect(step(0, "ArrowUp", 3)).toBe(1)
    expect(step(1, "ArrowDown", 3)).toBe(0)
    expect(step(0, "ArrowDown", 3)).toBe(-1)
  })

  it("stays on the oldest", () => {
    expect(step(2, "ArrowUp", 3)).toBe(2)
  })

  it("leaves ↓ in the empty Composer, and ↑ with nothing to recall", () => {
    expect(step(-1, "ArrowDown", 3)).toBeUndefined()
    expect(step(-1, "ArrowUp", 0)).toBeUndefined()
  })
})
