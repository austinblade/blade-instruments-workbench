import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, expect, test } from "vitest"

import { claimStateDir } from "./claim.ts"

let dir: string
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "workbench-claim-"))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** A pid no process has: above every OS's limit. */
const deadPid = () => 2_147_483_646

test("a second Host can't claim a State Dir a live Host holds", () => {
  const release = claimStateDir(dir, process.pid)
  expect(() => claimStateDir(dir, process.pid + 1)).toThrow(
    new RegExp(`pid ${process.pid}`)
  )
  release()
  claimStateDir(dir, process.pid + 1)()
})

test("a Claim left by a Host that has gone is taken over", () => {
  writeFileSync(join(dir, "host.claim"), String(deadPid()))
  expect(() => claimStateDir(dir, process.pid)()).not.toThrow()
})

test("releasing leaves another Host's Claim alone", () => {
  const release = claimStateDir(dir, process.pid)
  writeFileSync(join(dir, "host.claim"), String(deadPid()))
  release()
  expect(() => claimStateDir(dir, process.pid)()).not.toThrow()
})
