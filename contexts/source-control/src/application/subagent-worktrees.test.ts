import type { RepoChanges } from "@workbench/host-api"
import { describe, expect, test, vi } from "vitest"

import { subagentBranchName } from "../domain/subagent-worktree.ts"
import type { Repository } from "./ports/index.ts"
import { createSourceControl } from "./source-control.ts"

const clean = (over: Partial<RepoChanges>): RepoChanges => ({
  repo: true,
  staged: [],
  unstaged: [],
  ...over,
})

const trees: Record<string, RepoChanges> = {
  "/repo": clean({ root: "/repo", branch: "main" }),
  "/wt": clean({ root: "/wt", branch: "subagent/worker-abcd", worktree: true }),
}

function fakeRepository(over: Partial<Repository> = {}) {
  const repository = {
    changes: vi.fn(async (folder: string) => trees[folder] ?? clean({})),
    commonDir: vi.fn(async () => "/repo/.git"),
    localBranches: vi.fn(async () => ["main"]),
    headCommit: vi.fn(async () => "abc123"),
    createWorktree: vi.fn(async (_p: string, branch: string) => ({
      path: "/wt",
      branch,
    })),
    stage: vi.fn(async () => {}),
    commit: vi.fn(async () => ({ ok: true as const, hash: "h", subject: "s" })),
    unmergedCommits: vi.fn(async () => 1),
    mergeInTree: vi.fn(async () => ({
      ok: true as const,
      mergedInto: "main",
      fastForward: true,
    })),
    removeWorktree: vi.fn(async () => {}),
    ...over,
  }
  const sourceControl = createSourceControl({
    repository: repository as unknown as Repository,
    baseBranches: { get: () => null, set: () => {} },
    random: () => 0,
  })
  return { repository, sourceControl }
}

describe("subagentBranchName", () => {
  test("names the branch for the Agent, with a short suffix not taken", () => {
    expect(subagentBranchName("Code Reviewer!", [], () => 0)).toBe(
      "subagent/code-reviewer-aaaa"
    )
    let i = 0
    const name = subagentBranchName(
      "worker",
      ["subagent/worker-aaaa"],
      () => [0, 0, 0, 0, 0.5][i++ % 5] ?? 0
    )
    expect(name).toMatch(/^subagent\/worker-[a-z0-9]{4}$/)
    expect(name).not.toBe("subagent/worker-aaaa")
    expect(subagentBranchName("???", [], () => 0)).toBe("subagent/agent-aaaa")
  })
})

describe("createSubagentWorktree", () => {
  test("branches from the folder's current branch", async () => {
    const { repository, sourceControl } = fakeRepository()
    expect(
      await sourceControl.createSubagentWorktree("/repo", "worker")
    ).toEqual({ path: "/wt", branch: "subagent/worker-aaaa" })
    expect(repository.createWorktree).toHaveBeenCalledWith(
      "/repo",
      "subagent/worker-aaaa",
      "main"
    )
  })

  test("branches from the HEAD commit when detached", async () => {
    const { repository, sourceControl } = fakeRepository({
      changes: vi.fn(async () => clean({ root: "/d", branch: null })),
    })
    await sourceControl.createSubagentWorktree("/d", "worker")
    expect(repository.createWorktree).toHaveBeenCalledWith(
      "/d",
      "subagent/worker-aaaa",
      "abc123"
    )
  })

  test("is null outside a repository, or in one with no commits", async () => {
    for (const changes of [
      { repo: false, staged: [], unstaged: [] },
      clean({ root: "/u", unborn: true }),
    ]) {
      const { repository, sourceControl } = fakeRepository({
        changes: vi.fn(async () => changes),
      })
      expect(await sourceControl.createSubagentWorktree("/x", "w")).toBeNull()
      expect(repository.createWorktree).not.toHaveBeenCalled()
    }
  })
})

describe("mergeSubagentWorktree", () => {
  test("merges the branch, then removes the Worktree and its branch", async () => {
    const { repository, sourceControl } = fakeRepository()
    expect(
      await sourceControl.mergeSubagentWorktree("/wt", "/repo", "work")
    ).toEqual({ ok: true, merged: true, fastForward: true })
    expect(repository.mergeInTree).toHaveBeenCalledWith(
      "/repo",
      "subagent/worker-abcd",
      "main"
    )
    expect(repository.removeWorktree).toHaveBeenCalledWith(
      "/repo",
      "/wt",
      "subagent/worker-abcd"
    )
    expect(repository.commit).not.toHaveBeenCalled()
  })

  test("commits uncommitted Changes first, with the message", async () => {
    const dirty = clean({
      ...trees["/wt"],
      unstaged: [{ path: "a", status: "untracked", staged: false }],
    })
    const { repository, sourceControl } = fakeRepository({
      changes: vi.fn(async (f: string) =>
        f === "/wt" ? dirty : (trees[f] ?? clean({}))
      ),
    })
    await sourceControl.mergeSubagentWorktree("/wt", "/repo", "  work  ")
    expect(repository.stage).toHaveBeenCalledWith("/wt", [])
    expect(repository.commit).toHaveBeenCalledWith("/wt", "work")
  })

  test("with nothing to merge, only removes it", async () => {
    const { repository, sourceControl } = fakeRepository({
      unmergedCommits: vi.fn(async () => 0),
    })
    expect(
      await sourceControl.mergeSubagentWorktree("/wt", "/repo", "work")
    ).toEqual({ ok: true, merged: false, fastForward: false })
    expect(repository.mergeInTree).not.toHaveBeenCalled()
    expect(repository.removeWorktree).toHaveBeenCalled()
  })

  test("a merge whose Worktree can't be removed still merged, with a warning", async () => {
    const { sourceControl } = fakeRepository({
      removeWorktree: vi.fn(async () => {
        throw new Error("it is locked")
      }),
    })
    expect(
      await sourceControl.mergeSubagentWorktree("/wt", "/repo", "work")
    ).toEqual({
      ok: true,
      merged: true,
      fastForward: true,
      warning:
        "The Worktree at /wt could not be removed, so it is still there: it is locked",
    })
  })

  test("a refused merge keeps the Worktree and says why", async () => {
    const { repository, sourceControl } = fakeRepository({
      mergeInTree: vi.fn(async () => ({
        ok: false as const,
        reason: "conflict" as const,
        conflicts: ["a.txt"],
        error: "CONFLICT",
      })),
    })
    const outcome = await sourceControl.mergeSubagentWorktree(
      "/wt",
      "/repo",
      "work"
    )
    expect(outcome).toEqual({
      ok: false,
      error:
        "Merging subagent/worker-abcd into /repo conflicts in a.txt, so it was aborted and the Worktree kept.",
    })
    expect(repository.removeWorktree).not.toHaveBeenCalled()
  })

  test("a failed commit keeps the Worktree", async () => {
    const dirty = clean({
      ...trees["/wt"],
      staged: [{ path: "a", status: "added", staged: true }],
    })
    const { repository, sourceControl } = fakeRepository({
      changes: vi.fn(async (f: string) =>
        f === "/wt" ? dirty : (trees[f] ?? clean({}))
      ),
      commit: vi.fn(async () => ({ ok: false as const, error: "hook failed" })),
    })
    const outcome = await sourceControl.mergeSubagentWorktree(
      "/wt",
      "/repo",
      "work"
    )
    expect(outcome.ok).toBe(false)
    expect(repository.mergeInTree).not.toHaveBeenCalled()
    expect(repository.removeWorktree).not.toHaveBeenCalled()
  })

  test("refuses an empty message, a non-Worktree, or another repository", async () => {
    const { sourceControl } = fakeRepository()
    expect(
      (await sourceControl.mergeSubagentWorktree("/wt", "/repo", " ")).ok
    ).toBe(false)
    expect(
      (await sourceControl.mergeSubagentWorktree("/repo", "/repo", "m")).ok
    ).toBe(false)
    const other = fakeRepository({
      commonDir: vi.fn(async (f: string) => `${f}/.git`),
    })
    expect(
      (await other.sourceControl.mergeSubagentWorktree("/wt", "/repo", "m")).ok
    ).toBe(false)
  })
})
