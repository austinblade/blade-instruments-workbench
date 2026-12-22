import { expect, test } from "vitest"

import { runGit } from "./git.ts"
import { World } from "./world.ts"

test("a linked Worktree uses its Project's Extension choices without changing existing Sessions", async () => {
  const w = new World()
  try {
    const project = w.project("~/dev/tally")
    const other = w.project("~/dev/other")
    await runGit(project, ["init", "--quiet", "-b", "main"], w.home)
    await runGit(
      project,
      ["commit", "--quiet", "--allow-empty", "-m", "Initial"],
      w.home
    )
    const client = await w.mine()
    const first = await client.open(project)
    await client.setExtensionEnabled(project, "viewer", false)
    const worktree = await client.createWorktree(project, "work")
    const second = await client.open(worktree.path)
    expect(
      (await client.listExtensions(worktree.path)).find(
        (extension) => extension.id === "viewer"
      )?.enabled
    ).toBe(false)
    expect(
      (await client.listExtensions(other)).find(
        (extension) => extension.id === "viewer"
      )?.enabled
    ).toBe(true)
    expect(
      w.runtime.offeredTools.get(first)?.map((tool) => tool.name)
    ).toContain("open_viewer")
    expect(
      w.runtime.offeredTools.get(second)?.map((tool) => tool.name)
    ).not.toContain("open_viewer")
    await expect(
      client.extensionRequest(second, "viewer", "read", { path: "README.md" })
    ).rejects.toThrow("not enabled")
  } finally {
    await w.end()
  }
})
