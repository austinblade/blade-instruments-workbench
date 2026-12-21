import { describe, expect, it } from "vitest"

import { fuzzyMatch } from "./search-match"

describe("fuzzyMatch", () => {
  it("matches substrings and merges consecutive ranges", () => {
    const hit = fuzzyMatch("imp", "fix the importer")
    expect(hit).not.toBeNull()
    expect(hit!.ranges).toEqual([[8, 11]])
  })

  it("matches non-consecutive characters case-insensitively", () => {
    const hit = fuzzyMatch("KS", "wire keyboard shortcuts")
    expect(hit).not.toBeNull()
    expect(hit!.ranges).toEqual([
      [5, 6],
      [14, 15],
    ])
  })

  it("ranks word-boundary matches higher than mid-word matches", () => {
    const boundary = fuzzyMatch("bench", "importer benchmark")
    const midword = fuzzyMatch("bench", "workbenches")
    expect(boundary).not.toBeNull()
    expect(midword).not.toBeNull()
    expect(boundary!.score).toBeGreaterThan(midword!.score)
  })

  it("returns null when characters are missing", () => {
    expect(fuzzyMatch("zzzz", "fix the importer")).toBeNull()
  })
})
