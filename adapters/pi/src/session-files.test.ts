import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, expect, test } from "vitest"

import { piPaths } from "./launch.ts"
import { removeSessionFiles } from "./session-files.ts"

let stateDir: string | undefined
afterEach(() => stateDir && rmSync(stateDir, { recursive: true, force: true }))

test("removing a Session's files leaves every other Session's", () => {
  stateDir = mkdtempSync(join(tmpdir(), "workbench-pi-files-"))
  const { sessionDir } = piPaths(stateDir)
  mkdirSync(sessionDir, { recursive: true })
  for (const name of [
    "2026-12-20T10-00-00-000Z_abc.jsonl",
    "2026-12-20T11-00-00-000Z_xabc.jsonl",
    "2026-12-20T12-00-00-000Z_def.jsonl",
  ])
    writeFileSync(join(sessionDir, name), "{}\n")
  removeSessionFiles(stateDir, "abc")
  expect(readdirSync(sessionDir).sort()).toEqual([
    "2026-12-20T11-00-00-000Z_xabc.jsonl",
    "2026-12-20T12-00-00-000Z_def.jsonl",
  ])
})

test("a State Dir with no Sessions yet is no trouble", () => {
  stateDir = mkdtempSync(join(tmpdir(), "workbench-pi-files-"))
  expect(() => removeSessionFiles(stateDir!, "abc")).not.toThrow()
})
