import { describe, expect, it, vi } from "vitest"

import { browseFolders, projectBranch } from "./folders.ts"
import type { HostFolders } from "./ports/index.ts"

describe("browseFolders", () => {
  it("delegates to HostFolders.list with the requested path", async () => {
    const listed = {
      path: "/home/me/dev",
      parent: "/home/me",
      home: "/home/me",
      folders: ["tally"],
    }
    const folders: HostFolders = {
      list: vi.fn().mockResolvedValue(listed),
      branch: vi.fn(),
    }
    expect(await browseFolders(folders, "/home/me/dev")).toEqual(listed)
    expect(folders.list).toHaveBeenCalledWith("/home/me/dev")
  })
})

describe("projectBranch", () => {
  it("delegates to HostFolders.branch", async () => {
    const folders: HostFolders = {
      list: vi.fn(),
      branch: vi.fn().mockResolvedValue("main"),
    }
    expect(await projectBranch(folders, "/home/me/dev/tally")).toBe("main")
    expect(folders.branch).toHaveBeenCalledWith("/home/me/dev/tally")
  })
})
