import { appendFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, expect, test } from "vitest"

import { eventLogFiles } from "./event-logs.ts"

const dirs: string[] = []
const stateDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "workbench-event-logs-"))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true })
})

test("each Session's Events are kept in order, and load back in the order the Sessions opened", () => {
  const dir = stateDir()
  const store = eventLogFiles(dir)
  store.append("s-1", { type: "opened", project: "/tally" })
  store.append("s-2", { type: "opened", project: "/ledger" })
  store.append("s-1", { type: "prompted", text: "Add a --json flag" })
  expect(eventLogFiles(dir).load()).toEqual([
    {
      id: "s-1",
      events: [
        { type: "opened", project: "/tally" },
        { type: "prompted", text: "Add a --json flag" },
      ],
    },
    { id: "s-2", events: [{ type: "opened", project: "/ledger" }] },
  ])
  expect(readdirSync(join(dir, "event-logs"))).toHaveLength(2)
})

test("a last line a crash cut short is dropped, and the rest kept", () => {
  const dir = stateDir()
  eventLogFiles(dir).append("s-1", { type: "opened", project: "/tally" })
  appendFileSync(join(dir, "event-logs", "s-1.jsonl"), '{"type":"prom')
  expect(eventLogFiles(dir).load()).toEqual([
    { id: "s-1", events: [{ type: "opened", project: "/tally" }] },
  ])
})

test("a removed Session's log is gone, and the others kept", () => {
  const dir = stateDir()
  const store = eventLogFiles(dir)
  store.append("s-1", { type: "opened", project: "/tally" })
  store.append("s-2", { type: "opened", project: "/ledger" })
  store.remove("s-1")
  expect(store.load().map((log) => log.id)).toEqual(["s-2"])
})

test("nothing kept yet loads nothing", () => {
  expect(eventLogFiles(stateDir()).load()).toEqual([])
})
