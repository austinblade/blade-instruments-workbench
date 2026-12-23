import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { afterEach, describe, expect, it } from "vitest"

import { plainError, readDocument } from "./host-file.ts"

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

describe("plainError", () => {
  it("names a missing document as asked for, with no Host path", async () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), "wb-viewer-err-"))
    dirs.push(project)
    const scope = { projectPath: project, artifactsDir: project }
    const failure = await readDocument(scope, "docs/missing.md").catch(
      (error: unknown) => plainError("docs/missing.md", error)
    )
    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toBe(
      "Couldn't open docs/missing.md: there's no file at that path."
    )
  })

  it("passes the Viewer's own refusals through", () => {
    const refusal = new Error("The Viewer cannot open files inside .git.")
    expect(plainError(".git/config", refusal)).toBe(refusal)
  })
})
