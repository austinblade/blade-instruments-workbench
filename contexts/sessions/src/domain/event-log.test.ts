import { expect, test } from "vitest"

import { EventLog } from "./event-log.ts"

const filled = (count: number, window = 10) => {
  const log = new EventLog("s1", "e1", window)
  for (let i = 0; i < count; i++) log.append({ type: "run_started" })
  return log
}

test("Sequences count from 1 within a Session", () => {
  const log = filled(3)
  expect(log.position).toEqual({ epoch: "e1", sequence: 3 })
})

test("a Client on the same Epoch gets exactly what it missed", () => {
  const missed = filled(5).since({ epoch: "e1", sequence: 2 })
  expect(missed?.map((e) => e.sequence)).toEqual([3, 4, 5])
})

test("a Client that missed nothing gets nothing", () => {
  expect(filled(5).since({ epoch: "e1", sequence: 5 })).toEqual([])
})

test("another Epoch can't be replayed", () => {
  expect(filled(5).since({ epoch: "e0", sequence: 2 })).toBeUndefined()
})

test("a Sequence the Log never reached can't be replayed", () => {
  expect(filled(5).since({ epoch: "e1", sequence: 9 })).toBeUndefined()
})

test("a gap older than the window can't be replayed", () => {
  const log = filled(10, 4) // keeps 7 to 10
  expect(log.since({ epoch: "e1", sequence: 6 })?.length).toBe(4)
  expect(log.since({ epoch: "e1", sequence: 5 })).toBeUndefined()
})
