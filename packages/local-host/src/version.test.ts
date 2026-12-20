import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, expect, test } from "vitest"

import { codeVersion } from "./version.ts"

const root = mkdtempSync(join(tmpdir(), "workbench-version-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const write = (path: string, text: string) => {
  mkdirSync(join(root, path, ".."), { recursive: true })
  writeFileSync(join(root, path), text)
}

write("apps/host/src/main.ts", "start()")
write("contexts/sessions/src/sessions.ts", "export {}")
write("pnpm-lock.yaml", "lockfileVersion: '9.0'")

test("the Version changes when the Host's code does", () => {
  const before = codeVersion(root)
  expect(codeVersion(root)).toBe(before)
  write("contexts/sessions/src/sessions.ts", "export const changed = 1")
  expect(codeVersion(root)).not.toBe(before)
})

test("the Version changes when a dependency does", () => {
  const before = codeVersion(root)
  write("pnpm-lock.yaml", "lockfileVersion: '9.0'\n# another")
  expect(codeVersion(root)).not.toBe(before)
})

test("tests, the Workbench and installed packages don't change it", () => {
  const before = codeVersion(root)
  write("contexts/sessions/src/sessions.test.ts", "test()")
  write("apps/host/test/world.ts", "export {}")
  write("apps/web/src/app.tsx", "export {}")
  write("contexts/sessions/node_modules/x/index.js", "1")
  expect(codeVersion(root)).toBe(before)
})
