import { expect, test } from "vitest"

import { withinLimit } from "./tool-limit.ts"

const never = new AbortController().signal
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

test("a call out of time is aborted, and the Agent is told", async () => {
  let aborted = false
  const result = await withinLimit(20, never, (signal) => {
    signal.addEventListener("abort", () => (aborted = true))
    return new Promise(() => {})
  })
  expect(result.isError).toBe(true)
  expect(aborted).toBe(true)
})

test("time waiting on the person isn't counted", async () => {
  const result = await withinLimit(60, never, async (_signal, paused) => {
    await paused(() => sleep(150))
    return { text: "done" }
  })
  expect(result).toEqual({ text: "done" })
})

test("the Run ending aborts the call", async () => {
  const run = new AbortController()
  const result = withinLimit(5_000, run.signal, async (signal) => {
    await new Promise((done) => signal.addEventListener("abort", done))
    return { text: "stopped", isError: true }
  })
  run.abort()
  expect((await result).text).toBe("stopped")
})
