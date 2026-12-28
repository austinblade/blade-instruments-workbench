import { mkdtempSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { afterAll, expect, test } from "vitest"

import {
  clearHostRecord,
  isToken,
  pairedUrl,
  pairingToken,
  readHostRecord,
  stateDirFrom,
  writeHostRecord,
} from "./state-dir.ts"

const dir = mkdtempSync(join(tmpdir(), "workbench-state-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

test("the Pairing token is issued once and kept across restarts", () => {
  const token = pairingToken(dir)
  expect(pairingToken(dir)).toBe(token)
  expect(statSync(join(dir, "pairing.json")).mode & 0o777).toBe(0o600)
})

test("the paired URL is the running Host's, with its token", () => {
  const other = mkdtempSync(join(tmpdir(), "workbench-state-"))
  try {
    expect(pairedUrl(other)).toBeUndefined()
    const token = pairingToken(other)
    writeHostRecord(other, {
      pid: process.pid,
      origin: "http://127.0.0.1:4321",
      version: "1",
    })
    expect(pairedUrl(other)).toBe(`http://127.0.0.1:4321/#token=${token}`)
  } finally {
    rmSync(other, { recursive: true, force: true })
  }
})

test("only the token itself is the token", () => {
  const token = pairingToken(dir)
  expect(isToken(token, token)).toBe(true)
  expect(isToken(`${token}x`, token)).toBe(false)
  expect(isToken(null, token)).toBe(false)
})

test("the State Dir is the OS's place for app data unless the env says", () => {
  expect(stateDirFrom({}, "darwin", "/Users/me", false)).toBe(
    "/Users/me/Library/Application Support/Workbench"
  )
  expect(stateDirFrom({}, "linux", "/home/me", false)).toBe(
    "/home/me/.local/state/workbench"
  )
  expect(stateDirFrom({ WORKBENCH_STATE_DIR: dir }, "linux", "/home/me")).toBe(
    dir
  )
})

test("from source, the State Dir is not the installed app's", () => {
  expect(stateDirFrom({}, "darwin", "/Users/me")).toBe(
    "/Users/me/Library/Application Support/Workbench Dev"
  )
  expect(stateDirFrom({}, "linux", "/home/me")).toBe(
    "/home/me/.local/state/workbench-dev"
  )
  expect(stateDirFrom({ APPDATA: "/roaming" }, "win32", "/home/me")).toBe(
    "/roaming/Workbench Dev"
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

test("the Host Record is this user's, and only its own Host takes it away", () => {
  const record = { pid: 42, origin: "http://127.0.0.1:1", version: "1.0.0" }
  writeHostRecord(dir, record)
  expect(statSync(join(dir, "host.json")).mode & 0o777).toBe(0o600)
  clearHostRecord(dir, 43)
  expect(readHostRecord(dir)).toEqual(record)
  clearHostRecord(dir, 42)
  expect(readHostRecord(dir)).toBeUndefined()
})
