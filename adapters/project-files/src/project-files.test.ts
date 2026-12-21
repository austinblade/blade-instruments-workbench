import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import type {
  ProcessRunner,
  ProcessStart,
  RunningProcess,
} from "@workbench/sandbox"
import { afterAll, expect, test } from "vitest"

import { MOST_WALKED, projectFiles } from "./project-files.ts"

/*
 * The adapter over a scripted Process Runner: what it asks git, and what it
 * does with the answer. apps/host's project-files.test.ts runs it on the
 * real Runner and the real git.
 */

const root = mkdtempSync(join(tmpdir(), "project-files-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

/** A folder on PATH holding an executable `git` the runner never runs. */
const bin = join(root, "bin")
mkdirSync(bin)
writeFileSync(join(bin, "git"), "")
chmodSync(join(bin, "git"), 0o755)

/** A Runner whose every child writes `stdout` and exits with `code`. */
function scripted(stdout: string, code: number) {
  const started: ProcessStart[] = []
  const runner: ProcessRunner = {
    start(start) {
      started.push(start)
      const exit = Promise.resolve({ code, signal: null })
      const child: RunningProcess = {
        pid: 1,
        write: () => {},
        onStdout: (listener) => (listener(Buffer.from(stdout)), () => {}),
        onStderr: () => () => {},
        exited: exit,
        stop: () => exit,
      }
      return child
    },
  }
  return { runner, started }
}

/** A folder holding `files` (relative paths), made fresh. */
function folder(name: string, files: string[]) {
  const at = join(root, name)
  for (const file of files) {
    mkdirSync(dirname(join(at, file)), { recursive: true })
    writeFileSync(join(at, file), "")
  }
  mkdirSync(at, { recursive: true })
  return at
}

test("in a repository, the files are those git lists", async () => {
  const { runner, started } = scripted("src/export.ts\0README.md\0", 0)
  const files = projectFiles({
    runner,
    environment: { PATH: bin, HOME: root, SECRET: "no" },
  })
  expect(await files.files("/home/me/tally")).toEqual([
    "src/export.ts",
    "README.md",
  ])
  expect(started).toEqual([
    {
      project: "/home/me/tally",
      purpose: "git",
      command: join(bin, "git"),
      args: ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
      cwd: "/home/me/tally",
      env: { PATH: bin, HOME: root },
    },
  ])
})

test("when git fails, the folder is walked, past what is never meant", async () => {
  const project = folder("plain", [
    "src/export.ts",
    "README.md",
    ".env",
    ".git/config",
    ".cache/x.json",
    "node_modules/zod/index.js",
    "src/node_modules/a.js",
  ])
  const { runner } = scripted("", 128)
  const files = projectFiles({ runner, environment: { PATH: bin } })
  expect((await files.files(project)).sort()).toEqual([
    ".env",
    "README.md",
    "src/export.ts",
  ])
})

test("with no git on PATH, the folder is walked without asking", async () => {
  const project = folder("no-git", ["a.ts"])
  const { runner, started } = scripted("never.ts\0", 0)
  const files = projectFiles({ runner, environment: { PATH: "" } })
  expect(await files.files(project)).toEqual(["a.ts"])
  expect(started).toEqual([])
})

test(`a walk stops at ${MOST_WALKED} files`, async () => {
  const project = folder("huge", [])
  for (let i = 0; i < 4; i++) {
    const sub = join(project, `d${i}`)
    mkdirSync(sub)
    for (let j = 0; j < MOST_WALKED / 4 + 10; j++)
      writeFileSync(join(sub, `f${j}`), "")
  }
  const { runner } = scripted("", 1)
  const files = projectFiles({ runner, environment: { PATH: "" } })
  expect(await files.files(project)).toHaveLength(MOST_WALKED)
}, 30_000)
