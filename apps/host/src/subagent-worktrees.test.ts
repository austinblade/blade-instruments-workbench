import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { createGitRepository } from "@workbench/git"
import { createProcessRunner } from "@workbench/processes-node"
import { createSourceControl } from "@workbench/source-control"
import { afterAll, describe, expect, test } from "vitest"

import { runGit } from "../test/git.ts"

/*
 * Subagent Worktrees on the real Process Runner and the real git: made
 * from a folder, merged back into it, and kept when git refuses.
 */

const root = realpathSync(mkdtempSync(join(tmpdir(), "host-subagent-")))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const environment = {
  PATH: process.env.PATH,
  HOME: root,
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
}
const sourceControl = createSourceControl({
  repository: createGitRepository(createProcessRunner(), environment),
  baseBranches: { get: () => null, set: () => {} },
})

let count = 0
/** A repository with one commit of `a.txt` on `main`. */
async function repository() {
  const folder = join(root, `repo-${++count}`)
  mkdirSync(folder)
  const git = (...args: string[]) => runGit(folder, args, root)
  await git("init", "--quiet", "-b", "main")
  writeFileSync(join(folder, "a.txt"), "one\n")
  await git("add", "a.txt")
  await git("commit", "--quiet", "-m", "initial")
  return { folder, git }
}

const branches = async (git: (...args: string[]) => Promise<string>) =>
  (await git("branch", "--format=%(refname:short)")).trim().split("\n")

describe("createSubagentWorktree", () => {
  test("makes a Worktree beside the repository on a new branch", async () => {
    const { folder, git } = await repository()
    const made = await sourceControl.createSubagentWorktree(folder, "worker")
    expect(made?.branch).toMatch(/^subagent\/worker-[a-z0-9]{4}$/)
    expect(made?.path.startsWith(join(root, ".worktrees"))).toBe(true)
    expect(readFileSync(join(made?.path ?? "", "a.txt"), "utf8")).toBe("one\n")
    expect(await branches(git)).toContain(made?.branch)
  })

  test("from a Worktree, branches from that Worktree's branch", async () => {
    const { folder } = await repository()
    const first = await sourceControl.createSubagentWorktree(folder, "lead")
    if (!first) throw new Error("No Worktree")
    const wt = (...args: string[]) => runGit(first.path, args, root)
    writeFileSync(join(first.path, "b.txt"), "lead\n")
    await wt("add", "b.txt")
    await wt("commit", "--quiet", "-m", "lead")
    const second = await sourceControl.createSubagentWorktree(
      first.path,
      "worker"
    )
    expect(second?.path.startsWith(join(root, ".worktrees"))).toBe(true)
    expect(existsSync(join(second?.path ?? "", "b.txt"))).toBe(true)
  })

  test("is null outside a repository", async () => {
    const plain = join(root, "plain")
    mkdirSync(plain)
    expect(await sourceControl.createSubagentWorktree(plain, "w")).toBeNull()
  })
})

describe("mergeSubagentWorktree", () => {
  test("commits everything, fast-forwards, and removes the Worktree", async () => {
    const { folder, git } = await repository()
    const made = await sourceControl.createSubagentWorktree(folder, "worker")
    if (!made) throw new Error("No Worktree")
    writeFileSync(join(made.path, "a.txt"), "two\n")
    writeFileSync(join(made.path, "new.txt"), "new\n")
    expect(
      await sourceControl.mergeSubagentWorktree(made.path, folder, "work")
    ).toEqual({ ok: true, merged: true, fastForward: true })
    expect(readFileSync(join(folder, "a.txt"), "utf8")).toBe("two\n")
    expect(readFileSync(join(folder, "new.txt"), "utf8")).toBe("new\n")
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("work")
    expect(existsSync(made.path)).toBe(false)
    expect(await branches(git)).toEqual(["main"])
  })

  test("makes a merge commit when the folder moved on", async () => {
    const { folder, git } = await repository()
    const made = await sourceControl.createSubagentWorktree(folder, "worker")
    if (!made) throw new Error("No Worktree")
    writeFileSync(join(made.path, "sub.txt"), "sub\n")
    writeFileSync(join(folder, "main.txt"), "main\n")
    await git("add", "main.txt")
    await git("commit", "--quiet", "-m", "main moved")
    expect(
      await sourceControl.mergeSubagentWorktree(made.path, folder, "work")
    ).toEqual({ ok: true, merged: true, fastForward: false })
    expect(existsSync(join(folder, "sub.txt"))).toBe(true)
    expect(await branches(git)).toEqual(["main"])
  })

  test("with nothing to merge, removes it and says so", async () => {
    const { folder, git } = await repository()
    const made = await sourceControl.createSubagentWorktree(folder, "worker")
    if (!made) throw new Error("No Worktree")
    expect(
      await sourceControl.mergeSubagentWorktree(made.path, folder, "work")
    ).toEqual({ ok: true, merged: false, fastForward: false })
    expect(existsSync(made.path)).toBe(false)
    expect(await branches(git)).toEqual(["main"])
  })

  test("a locked Worktree is merged, and kept with a warning", async () => {
    const { folder, git } = await repository()
    const made = await sourceControl.createSubagentWorktree(folder, "worker")
    if (!made) throw new Error("No Worktree")
    writeFileSync(join(made.path, "b.txt"), "sub\n")
    await git("worktree", "lock", made.path)
    const outcome = await sourceControl.mergeSubagentWorktree(
      made.path,
      folder,
      "work"
    )
    expect(outcome).toMatchObject({
      ok: true,
      merged: true,
      warning: expect.stringContaining("could not be removed"),
    })
    expect(readFileSync(join(folder, "b.txt"), "utf8")).toBe("sub\n")
    expect(existsSync(made.path)).toBe(true)
  })

  test("a conflict is aborted, and the Worktree kept", async () => {
    const { folder, git } = await repository()
    const made = await sourceControl.createSubagentWorktree(folder, "worker")
    if (!made) throw new Error("No Worktree")
    writeFileSync(join(made.path, "a.txt"), "sub\n")
    writeFileSync(join(folder, "a.txt"), "main\n")
    await git("commit", "--quiet", "-am", "main moved")
    const outcome = await sourceControl.mergeSubagentWorktree(
      made.path,
      folder,
      "work"
    )
    expect(outcome).toEqual({
      ok: false,
      error: expect.stringContaining("conflicts in a.txt"),
    })
    expect(existsSync(made.path)).toBe(true)
    expect((await git("status", "--porcelain")).trim()).toBe("")
    expect(readFileSync(join(folder, "a.txt"), "utf8")).toBe("main\n")
  })

  test("uncommitted Changes git refuses over keep the Worktree", async () => {
    const { folder, git } = await repository()
    const made = await sourceControl.createSubagentWorktree(folder, "worker")
    if (!made) throw new Error("No Worktree")
    writeFileSync(join(made.path, "a.txt"), "sub\n")
    writeFileSync(join(folder, "a.txt"), "dirty\n")
    const outcome = await sourceControl.mergeSubagentWorktree(
      made.path,
      folder,
      "work"
    )
    expect(outcome.ok).toBe(false)
    expect(existsSync(made.path)).toBe(true)
    expect(readFileSync(join(folder, "a.txt"), "utf8")).toBe("dirty\n")
    expect(await branches(git)).toContain(made.branch)
  })
})
