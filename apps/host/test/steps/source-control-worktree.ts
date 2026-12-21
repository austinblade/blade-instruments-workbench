import { existsSync } from "node:fs"
import { relative } from "node:path"

import type {
  BaseBranch,
  CommitOutcome,
  FinishReport,
  MergeOutcome,
  RepoChanges,
  WorktreeCreated,
} from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { runGit } from "../git.ts"
import { world } from "../world.ts"

export type ScState = {
  repo: string
  worktree?: string
  changes?: RepoChanges
  commit?: CommitOutcome
  created?: WorktreeCreated
  base?: BaseBranch
  finish?: FinishReport
  merge?: MergeOutcome
}

export function registerWorktreeSteps(
  step: Parameters<Steps>[0],
  getState: () => ScState,
  initRepo: (name: string, branch?: string) => Promise<string>,
  writeRel: (folder: string, rel: string, content: string) => void
) {
  step("a git repository on {string}", async (branch: string) => {
    await initRepo("sc-wt", branch)
  })

  step(
    "a git repository with local branch {string}",
    async (branch: string) => {
      await initRepo("sc-base", branch)
    }
  )

  step(
    "a git repository on {string} with a Worktree on {string} one commit ahead",
    async (base: string, branch: string) => {
      const repo = await initRepo("sc-finish", base)
      const client = await world().mine()
      const created = await client.createWorktree(repo, branch)
      getState().worktree = created.path
      writeRel(created.path, "src/feature.ts", "export const ok = true\n")
      await runGit(created.path, ["add", "src/feature.ts"], world().home)
      await runGit(
        created.path,
        ["commit", "--quiet", "-m", "feat: worktree commit"],
        world().home
      )
    }
  )

  step(
    "a git repository on {string} with a Worktree on {string} that both edited {string}",
    async (base: string, branch: string, file: string) => {
      const repo = await initRepo("sc-conflict", base)
      writeRel(repo, file, "line 1\n")
      await runGit(repo, ["add", file], world().home)
      await runGit(repo, ["commit", "--quiet", "-m", "add file"], world().home)

      const client = await world().mine()
      const created = await client.createWorktree(repo, branch)
      getState().worktree = created.path

      writeRel(created.path, file, "worktree version\n")
      await runGit(created.path, ["add", file], world().home)
      await runGit(
        created.path,
        ["commit", "--quiet", "-m", "worktree edit"],
        world().home
      )

      writeRel(repo, file, "main version\n")
      await runGit(repo, ["add", file], world().home)
      await runGit(repo, ["commit", "--quiet", "-m", "main edit"], world().home)
    }
  )

  step(
    "a Client creates a Worktree for it on branch {string}",
    async (branch: string) => {
      const client = await world().mine()
      getState().created = await client.createWorktree(getState().repo, branch)
    }
  )

  step("a Client creates another Worktree with no branch name", async () => {
    const client = await world().mine()
    getState().created = await client.createWorktree(getState().repo)
  })

  step("a Client checks the Base Branch", async () => {
    const client = await world().mine()
    getState().base = await client.readBaseBranch(getState().repo)
  })

  step("a Client sets the Base Branch to {string}", async (branch: string) => {
    const client = await world().mine()
    getState().base = await client.setBaseBranch(getState().repo, branch)
  })

  step("a Client clears the Base Branch override", async () => {
    const client = await world().mine()
    getState().base = await client.setBaseBranch(getState().repo, null)
  })

  step(
    "a Client checks Finish for the Worktree while it has an unstaged file",
    async () => {
      writeRel(getState().worktree!, "scratch.txt", "dirty\n")
      const client = await world().mine()
      getState().finish = await client.readFinishReport(getState().worktree!)
    }
  )

  step("the unstaged file is discarded", async () => {
    const client = await world().mine()
    await client.discardFiles(getState().worktree!, ["scratch.txt"])
    getState().finish = await client.readFinishReport(getState().worktree!)
  })

  step("a Client merges the Worktree into {string}", async () => {
    const client = await world().mine()
    getState().merge = await client.mergeWorktree(getState().worktree!)
  })

  step(
    "a linked Worktree exists outside the repository on branch {string}",
    (branch: string) => {
      const state = getState()
      expect(state.created?.branch).toBe(branch)
      expect(existsSync(state.created!.path)).toBe(true)
      expect(relative(state.repo, state.created!.path).startsWith("..")).toBe(
        true
      )
    }
  )

  step("a linked Worktree exists on a generated branch name", () => {
    const state = getState()
    expect(state.created?.branch).toMatch(/^wb\/[a-z]+-[a-z]+/)
    expect(existsSync(state.created!.path)).toBe(true)
  })

  step("it resolves to {string}", (branch: string) => {
    expect(getState().base?.branch).toBe(branch)
    expect(getState().base?.source).toBe("local")
  })

  step("it remembers {string} for that repository", (branch: string) => {
    expect(getState().base?.branch).toBe(branch)
    expect(getState().base?.source).toBe("remembered")
  })

  step("it resolves back to {string}", (branch: string) => {
    expect(getState().base?.branch).toBe(branch)
    expect(getState().base?.source).toBe("local")
  })

  step("Finish is blocked because the Worktree has uncommitted Changes", () => {
    expect(getState().finish?.verdict).toBe("blocked")
    expect(getState().finish?.blockers).toContain("uncommitted")
  })

  step("Finish is ready to merge into {string}", (branch: string) => {
    expect(getState().finish?.verdict).toBe("ready")
    expect(getState().finish?.base.branch).toBe(branch)
    expect(getState().finish?.ahead).toBe(1)
  })

  step(
    "{string} in the receiving tree contains the Worktree's commit",
    async () => {
      expect(getState().merge?.ok).toBe(true)
      const log = await runGit(
        getState().repo,
        ["log", "-1", "--format=%s"],
        world().home
      )
      expect(log.trim()).toBe("feat: worktree commit")
    }
  )

  step(
    "the merge is aborted with {string} listed as conflicting",
    (file: string) => {
      const merge = getState().merge
      expect(merge?.ok).toBe(false)
      if (merge && !merge.ok) {
        expect(merge.reason).toBe("conflict")
        expect(merge.conflicts).toContain(file)
      }
    }
  )

  step(
    "the receiving tree is left clean on {string}",
    async (branch: string) => {
      const client = await world().mine()
      const changes = await client.readChanges(getState().repo)
      expect(changes.branch).toBe(branch)
      expect(changes.staged).toEqual([])
      expect(changes.unstaged).toEqual([])
    }
  )
}
