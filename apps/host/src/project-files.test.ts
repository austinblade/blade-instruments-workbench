import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { createProcessRunner } from "@workbench/processes-node"
import { projectFiles } from "@workbench/project-files"
import { afterAll, expect, test } from "vitest"

import { runGit } from "../test/git.ts"

/*
 * The ProjectFolder the Host composes, on the real Process Runner and the
 * real git: a repository's files are those git keeps, and a plain folder's
 * are those a walk finds.
 */

const root = mkdtempSync(join(tmpdir(), "host-project-files-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const folder = projectFiles({ runner: createProcessRunner() })

/** A folder at `name` holding empty `files`. */
function holding(name: string, files: string[]) {
  const at = join(root, name)
  mkdirSync(at, { recursive: true })
  for (const file of files) {
    mkdirSync(dirname(join(at, file)), { recursive: true })
    writeFileSync(join(at, file), "")
  }
  return at
}

test("a repository's files are those git keeps, never those it ignores", async () => {
  const project = holding("repo", ["src/export.ts", "dist/export.js"])
  await runGit(project, ["init", "--quiet"], root)
  writeFileSync(join(project, ".gitignore"), "dist/\n")
  await runGit(project, ["add", "src/export.ts"], root)
  holding("repo", ["notes.md"])
  expect((await folder.files(project)).sort()).toEqual([
    ".gitignore",
    "notes.md",
    "src/export.ts",
  ])
})

test("a plain folder's files are those a walk finds", async () => {
  const project = holding("plain", [
    "src/export.ts",
    "dist/export.js",
    "node_modules/zod/index.js",
    ".cache/x",
  ])
  expect((await folder.files(project)).sort()).toEqual([
    "dist/export.js",
    "src/export.ts",
  ])
})
