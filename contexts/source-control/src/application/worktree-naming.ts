import {
  branchNameFor,
  isGeneratedBranchName,
} from "../domain/worktree-name.ts"
import type { BaseBranchStore, Repository } from "./ports/index.ts"

export type WorktreeNaming = {
  /**
   * Rename the branch of the Worktree at `folder` for the work called
   * `name`, and return it. Null, and nothing changed, unless the branch
   * still has the name it was generated, and was never pushed. The folder
   * stays where it is: Agents and Terminals work in it.
   */
  nameWorktree(folder: string, name: string): Promise<string | null>
}

export function createWorktreeNaming(
  repository: Repository,
  baseBranches: BaseBranchStore
): WorktreeNaming {
  return {
    async nameWorktree(folder, name) {
      const { worktree, branch } = await repository.changes(folder)
      if (!worktree || !branch || !isGeneratedBranchName(branch)) return null
      if (await repository.isPushed(folder, branch)) return null
      // A person merges other work into it, by that name.
      const key = await repository.commonDir(folder)
      if (key && baseBranches.get(key) === branch) return null
      const taken = await repository.localBranches(folder)
      const named = branchNameFor(name, taken)
      if (!named) return null
      await repository.renameBranch(folder, branch, named)
      return named
    },
  }
}
