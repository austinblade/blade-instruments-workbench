import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, expect, test } from "vitest"

import { folderToShow, fromHost } from "./bridge-asks.ts"

const ORIGIN = "http://127.0.0.1:4100"
const root = mkdtempSync(join(tmpdir(), "bridge-asks-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

/** An ask from a frame at `url`; the window's main frame unless `sub`. */
function ask(url: string, { sub = false } = {}) {
  const frame = { url }
  return { senderFrame: frame, sender: { mainFrame: sub ? {} : frame } }
}

test("only the Host's own page, in a main frame, asks", () => {
  expect(fromHost(ask(`${ORIGIN}/sessions/1`), ORIGIN)).toBe(true)
  expect(fromHost(ask("http://127.0.0.1:4101/"), ORIGIN)).toBe(false)
  expect(fromHost(ask(`${ORIGIN}/`, { sub: true }), ORIGIN)).toBe(false)
  expect(fromHost(ask("not a url"), ORIGIN)).toBe(false)
  expect(
    fromHost({ senderFrame: null, sender: { mainFrame: null } }, ORIGIN)
  ).toBe(false)
})

test("a folder is shown only when the Host asks, and it is one", () => {
  const file = join(root, "SKILL.md")
  writeFileSync(file, "")
  const host = ask(`${ORIGIN}/`)
  expect(folderToShow(host, ORIGIN, root)).toBe(root)
  expect(folderToShow(ask("https://elsewhere.example/"), ORIGIN, root)).toBe(
    undefined
  )
  expect(folderToShow(host, ORIGIN, file)).toBeUndefined()
  // A folder, but relative: to wherever Desktop happens to run.
  expect(folderToShow(host, ORIGIN, ".")).toBeUndefined()
  expect(folderToShow(host, ORIGIN, join(root, "gone"))).toBeUndefined()
  expect(folderToShow(host, ORIGIN, 42)).toBeUndefined()
})
