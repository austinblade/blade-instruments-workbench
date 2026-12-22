import { describe, expect, it } from "vitest"

import { ScrollbackBuffer } from "./scrollback.ts"

describe("ScrollbackBuffer", () => {
  it("preserves chunks in order while within capacity", () => {
    const buf = new ScrollbackBuffer(32)
    buf.append("hello ")
    buf.append("world")
    expect(buf.read()).toBe("hello world")
  })

  it("trims the oldest output once capacity is exceeded", () => {
    const buf = new ScrollbackBuffer(10)
    buf.append("123456")
    buf.append("7890")
    buf.append("abc")
    expect(buf.read()).toBe("4567890abc")
  })

  it("keeps the tail of a single chunk larger than capacity", () => {
    const buf = new ScrollbackBuffer(5)
    buf.append("0123456789")
    expect(buf.read()).toBe("56789")
  })
})
