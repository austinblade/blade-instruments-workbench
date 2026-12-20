import { mkdtempSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { afterAll, expect, test } from "vitest"

import { isToken, pairingToken, stateDirFrom } from "./state-dir.ts"

const dir = mkdtempSync(join(tmpdir(), "workbench-state-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

test("the Pairing token is issued once and kept across restarts", () => {
  const token = pairingToken(dir)
  expect(pairingToken(dir)).toBe(token)
  expect(statSync(join(dir, "pairing.json")).mode & 0o777).toBe(0o600)
})

test("only the token itself is the token", () => {
  const token = pairingToken(dir)
  expect(isToken(token, token)).toBe(true)
  expect(isToken(`${token}x`, token)).toBe(false)
  expect(isToken(null, token)).toBe(false)
})

test("the State Dir is the OS's place for app data unless the env says", () => {
  expect(stateDirFrom({}, "darwin", "/Users/me")).toBe(
    "/Users/me/Library/Application Support/Workbench"
  )
  expect(stateDirFrom({}, "linux", "/home/me")).toBe(
    "/home/me/.local/state/workbench"
  )
  expect(stateDirFrom({ WORKBENCH_STATE_DIR: dir }, "linux", "/home/me")).toBe(
    dir
  )
})

test("the State Dir is never in this repository or in ~/.pi", () => {
  const repo = fileURLToPath(new URL("../../..", import.meta.url))
  expect(() =>
    stateDirFrom(
      { WORKBENCH_STATE_DIR: join(repo, ".state") },
      "linux",
      "/home/me"
    )
  ).toThrow(/never/)
  expect(() =>
    stateDirFrom(
      { WORKBENCH_STATE_DIR: "/home/me/.pi/state" },
      "linux",
      "/home/me"
    )
  ).toThrow(/never/)
})
