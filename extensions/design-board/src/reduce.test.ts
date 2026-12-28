import { describe, expect, it } from "vitest"

import { DesignRefusal, emptyDesign, type DesignRecord } from "./design.ts"
import { describeOps } from "./describe.ts"
import { applyDesignOp } from "./reduce.ts"
import { applyStep, diffDesign } from "./steps.ts"

const html = (body: string) => `<!doctype html><body>${body}</body>`
const withHome = (body = "<h1>Hi</h1>"): DesignRecord =>
  applyDesignOp(emptyDesign("pricing", "Pricing"), {
    op: "add",
    artboard: { id: "home", name: "Home", html: html(body) },
  })

describe("applyDesignOp", () => {
  it("places a new Artboard right of the last, at a laptop's size", () => {
    const two = applyDesignOp(withHome(), {
      op: "add",
      artboard: { id: "about", name: "About", html: html("") },
    })
    expect(two.artboards[1]).toMatchObject({
      x: 1280 + 120,
      y: 0,
      width: 1280,
      height: 800,
    })
  })

  it("edits by replacing text that occurs exactly once", () => {
    const edited = applyDesignOp(withHome(), {
      op: "edit",
      id: "home",
      edits: [{ oldText: "Hi", newText: "Hello" }],
    })
    expect(edited.artboards[0]?.html).toBe(html("<h1>Hello</h1>"))
  })

  it("refuses an edit whose text occurs twice, saying how often", () => {
    expect(() =>
      applyDesignOp(withHome("<p>a</p><p>a</p>"), {
        op: "edit",
        id: "home",
        edits: [{ oldText: "a", newText: "b" }],
      })
    ).toThrow(/occurs 2 times/)
  })

  it("refuses a choice Tweak with one option", () => {
    expect(() =>
      applyDesignOp(withHome(), {
        op: "update",
        id: "home",
        patch: {
          tweaks: [
            { key: "layout", kind: "choice", default: "a", options: ["a"] },
          ],
        },
      })
    ).toThrow(DesignRefusal)
  })

  it("removes an Artboard with its Design Comments", () => {
    const commented = applyDesignOp(withHome(), {
      op: "comment",
      comment: {
        id: "m1",
        artboard: "home",
        x: 1,
        y: 2,
        text: "Shorter",
        at: 0,
      },
    })
    const removed = applyDesignOp(commented, { op: "remove", id: "home" })
    expect(removed.artboards).toEqual([])
    expect(removed.comments).toEqual([])
  })
})

describe("steps", () => {
  it("undoes and redoes a batch by its two sides", () => {
    const before = withHome()
    const after = applyDesignOp(before, { op: "move", id: "home", x: 40 })
    const step = diffDesign(before, after)!
    expect(applyStep(after, step.before).artboards[0]?.x).toBe(0)
    expect(applyStep(before, step.after).artboards[0]?.x).toBe(40)
    expect(describeOps(before, [{ op: "move", id: "home", x: 40 }])).toBe(
      "Moved Home"
    )
  })
})
