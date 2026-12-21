import { chmodSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { runGit } from "../git.ts"
import { world } from "../world.ts"

import {
  registerWorktreeSteps,
  type ScState,
} from "./source-control-worktree.ts"

let state: ScState = { repo: "" }

function writeRel(folder: string, rel: string, content: string) {
  const abs = join(folder, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, content, "utf8")
}

async function initRepo(name: string, branch = "main") {
  const folder = world().project(`~/dev/${name}`)
  const home = world().home
  await runGit(folder, ["init", "--quiet", "-b", branch], home)
  await runGit(folder, ["config", "user.name", "Test"], home)
  await runGit(folder, ["config", "user.email", "test@example.com"], home)
  writeRel(folder, "README.md", "# Test\n")
  await runGit(folder, ["add", "README.md"], home)
  await runGit(folder, ["commit", "--quiet", "-m", "initial"], home)
  state = { repo: folder }
  return folder
}

export const sourceControlSteps: Steps = (step) => {
  registerWorktreeSteps(step, () => state, initRepo, writeRel)

  step(
    "a git repository with a staged change, an unstaged change, and an untracked file",
    async () => {
      const repo = await initRepo("sc-read")
      writeRel(repo, "src/staged.ts", "export const a = 1\n")
      writeRel(repo, "src/unstaged.ts", "export const b = 1\n")
      await runGit(
        repo,
        ["add", "src/staged.ts", "src/unstaged.ts"],
        world().home
      )
      await runGit(repo, ["commit", "--quiet", "-m", "base"], world().home)
      writeRel(repo, "src/staged.ts", "export const a = 2\n")
      await runGit(repo, ["add", "src/staged.ts"], world().home)
      writeRel(repo, "src/unstaged.ts", "export const b = 2\n")
      writeRel(repo, "notes.txt", "hello\n")
    }
  )

  step(
    "a git repository with an unstaged edit to {string} and an untracked file {string}",
    async (tracked: string, untracked: string) => {
      const repo = await initRepo("sc-mutate")
      writeRel(repo, tracked, "export const v = 1\n")
      await runGit(repo, ["add", tracked], world().home)
      await runGit(
        repo,
        ["commit", "--quiet", "-m", "add tracked"],
        world().home
      )
      writeRel(repo, tracked, "export const v = 2\n")
      writeRel(repo, untracked, "scratch\n")
    }
  )

  step("a plain folder with no git repository", () => {
    const folder = world().project("~/dev/plain-folder")
    writeRel(folder, "hello.txt", "hi\n")
    state = { repo: folder }
  })

  step(
    "a git repository with staged {string} and unstaged {string}",
    async (stagedFile: string, unstagedFile: string) => {
      const repo = await initRepo("sc-commit")
      writeRel(repo, stagedFile, "export const a = 1\n")
      writeRel(repo, unstagedFile, "export const b = 1\n")
      await runGit(repo, ["add", stagedFile], world().home)
    }
  )

  step(
    "a git repository whose pre-commit hook exits 1 with {string}",
    async (output: string) => {
      const repo = await initRepo("sc-hook")
      const hook = join(repo, ".git", "hooks", "pre-commit")
      writeFileSync(hook, `#!/bin/sh\necho "${output}" >&2\nexit 1\n`, "utf8")
      chmodSync(hook, 0o755)
    }
  )

  step("{string} is staged", async (file: string) => {
    writeRel(state.repo, file, "export const x = 1\n")
    await runGit(state.repo, ["add", file], world().home)
  })

  step("a Client reads Changes for that repository", async () => {
    state.changes = await (await world().mine()).readChanges(state.repo)
  })

  step("a Client reads Changes for that folder", async () => {
    state.changes = await (await world().mine()).readChanges(state.repo)
  })

  step("a Client stages {string}", async (file: string) => {
    state.changes = await (await world().mine()).stageFiles(state.repo, [file])
  })

  step("a Client unstages {string}", async (file: string) => {
    state.changes = await (
      await world().mine()
    ).unstageFiles(state.repo, [file])
  })

  step(
    "a Client discards {string} and {string}",
    async (first: string, second: string) => {
      state.changes = await (
        await world().mine()
      ).discardFiles(state.repo, [first, second])
    }
  )

  step("a Client commits with message {string}", async (message: string) => {
    state.commit = await (
      await world().mine()
    ).commitChanges(state.repo, message)
  })

  step(
    "it reports the repository's branch, the staged file, and both unstaged files",
    () => {
      expect(state.changes?.repo).toBe(true)
      expect(state.changes?.branch).toBe("main")
      expect(state.changes?.staged.map((f) => f.path)).toEqual([
        "src/staged.ts",
      ])
      expect(state.changes?.unstaged.map((f) => f.path).sort()).toEqual([
        "notes.txt",
        "src/unstaged.ts",
      ])
    }
  )

  step("reading a file's diff returns its old and new contents", async () => {
    const client = await world().mine()
    const stagedDiff = await client.readFileDiff(
      state.repo,
      "src/staged.ts",
      true
    )
    expect(stagedDiff.oldText).toContain("a = 1")
    expect(stagedDiff.newText).toContain("a = 2")
    const unstagedDiff = await client.readFileDiff(
      state.repo,
      "src/unstaged.ts",
      false
    )
    expect(unstagedDiff.oldText).toContain("b = 1")
    expect(unstagedDiff.newText).toContain("b = 2")
  })

  step("{string} is staged and no longer unstaged", (file: string) => {
    expect(state.changes?.staged.some((f) => f.path === file)).toBe(true)
    expect(state.changes?.unstaged.some((f) => f.path === file)).toBe(false)
  })

  step("{string} is unstaged again", (file: string) => {
    expect(state.changes?.staged.some((f) => f.path === file)).toBe(false)
    expect(state.changes?.unstaged.some((f) => f.path === file)).toBe(true)
  })

  step("the repository has no uncommitted Changes", () => {
    expect(state.changes?.staged).toEqual([])
    expect(state.changes?.unstaged).toEqual([])
  })

  step("it reports that the folder is not a git repository", () => {
    expect(state.changes?.repo).toBe(false)
  })

  step(
    "HEAD's commit message is {string} and contains {string}",
    async (message: string, file: string) => {
      expect(state.commit?.ok).toBe(true)
      const subject = (
        await runGit(state.repo, ["log", "-1", "--format=%s"], world().home)
      ).trim()
      expect(subject).toBe(message)
      const files = await runGit(
        state.repo,
        ["show", "--name-only", "--format=", "HEAD"],
        world().home
      )
      expect(files).toContain(file)
    }
  )

  step("{string} remains unstaged", async (file: string) => {
    const changes = await (await world().mine()).readChanges(state.repo)
    expect(changes.unstaged.some((f) => f.path === file)).toBe(true)
  })

  step("the Commit is refused with {string}", (expected: string) => {
    expect(state.commit?.ok).toBe(false)
    if (state.commit && !state.commit.ok) {
      expect(state.commit.error).toContain(expected)
    }
  })

  step("{string} remains staged", async (file: string) => {
    const changes = await (await world().mine()).readChanges(state.repo)
    expect(changes.staged.some((f) => f.path === file)).toBe(true)
  })
}
