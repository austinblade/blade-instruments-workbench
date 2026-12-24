import { expect, test } from "vitest"

import { readContext, readingText } from "./context-reading"

const k = (n: number) => `${Math.round(n / 1000)}k`
const usage = { contextTokens: 152_000, window: 1_000_000, budget: 400_000 }

test("the context reads as its share of the budget", () => {
  const reading = readContext({ usage })!
  expect(readingText(reading, k)).toBe("38%")
  expect(reading).toMatchObject({ warning: false })
})

test("it warns from 85% of the budget", () => {
  expect(
    readContext({ usage: { ...usage, contextTokens: 336_000 } })
  ).toMatchObject({ warning: false })
  expect(
    readContext({ usage: { ...usage, contextTokens: 340_000 } })
  ).toMatchObject({ warning: true })
})

test("a Session that won't compact is measured against its window", () => {
  const reading = readContext({
    usage: { contextTokens: 560_000, window: 1_000_000 },
    compactsAutomatically: false,
  })!
  expect(readingText(reading, k)).toBe("56% · won't compact")
  expect(reading).toMatchObject({ warning: true })
})

test("unknown usage reads as nothing, never zero", () => {
  expect(readContext({ usage: {} })).toBeUndefined()
  expect(readContext({ usage: { cost: 0.18 } })).toBeUndefined()
})

test("with no budget or window it reads in tokens", () => {
  expect(
    readingText(readContext({ usage: { contextTokens: 152_000 } })!, k)
  ).toBe("152k")
})

test("a Compaction reads as it goes, then as an estimate", () => {
  const compacting = readContext({
    usage,
    compaction: { state: "compacting" },
  })!
  expect(readingText(compacting, k)).toBe("Compacting…")
  const compacted = readContext({
    usage,
    compaction: { state: "compacted", after: 36_000 },
  })!
  expect(readingText(compacted, k)).toBe("Compacted")
  expect(compacted).toMatchObject({ estimate: 36_000, percent: 9 })
})
