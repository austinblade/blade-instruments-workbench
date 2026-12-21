import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, expect, test } from "vitest"

import { attachmentFiles } from "./attachment-files.ts"

const stateDir = mkdtempSync(join(tmpdir(), "attachment-files-"))
afterAll(() => rmSync(stateDir, { recursive: true, force: true }))

test("an Attachment is kept as its bytes, by an id of the Host's, and read back", () => {
  const files = attachmentFiles(stateDir)
  const kept = files.keep("s1", {
    name: "a.txt",
    kind: "text",
    mimeType: "text/plain",
    data: btoa("date,amount"),
  })
  expect(kept).toMatchObject({ name: "a.txt", kind: "text", size: 11 })
  expect(kept).not.toHaveProperty("data")
  expect(atob(files.read("s1", kept.id))).toBe("date,amount")
})

test("an id that isn't the Host's names no file", () => {
  const files = attachmentFiles(stateDir)
  expect(() => files.read("s1", "../../pairing.json")).toThrow(
    "There is no Attachment ../../pairing.json"
  )
})

test("removing a Session's Attachments removes its folder", () => {
  const files = attachmentFiles(stateDir)
  files.keep("s2", {
    name: "a.png",
    kind: "image",
    mimeType: "image/png",
    data: "AQID",
  })
  files.remove("s2")
  expect(existsSync(join(stateDir, "attachments", "s2"))).toBe(false)
})
