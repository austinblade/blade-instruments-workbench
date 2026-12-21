import type { Command } from "@workbench/host-api"
import type { SourceControl } from "@workbench/source-control"

export async function runSourceControl(
  command: Command,
  sourceControl: SourceControl,
  resolveProject: (project: string) => Promise<string>
) {
  switch (command.type) {
    case "read_changes":
      return sourceControl.readChanges(await resolveProject(command.project))
    case "read_file_diff":
      return sourceControl.readFileDiff(
        await resolveProject(command.project),
        command.path,
        command.staged
      )
    case "stage_files":
      return sourceControl.stage(
        await resolveProject(command.project),
        command.paths
      )
    case "unstage_files":
      return sourceControl.unstage(
        await resolveProject(command.project),
        command.paths
      )
    case "discard_files":
      return sourceControl.discard(
        await resolveProject(command.project),
        command.paths
      )
    case "commit_changes":
      return sourceControl.commit(
        await resolveProject(command.project),
        command.message
      )
    case "list_branches":
      return sourceControl.listBranches(await resolveProject(command.project))
    case "checkout_branch":
      return sourceControl.checkoutBranch(
        await resolveProject(command.project),
        command.branch
      )
    case "create_worktree":
      return sourceControl.createWorktree(
        await resolveProject(command.project),
        command.branch,
        command.from
      )
    case "read_base_branch":
      return sourceControl.readBaseBranch(await resolveProject(command.project))
    case "set_base_branch":
      return sourceControl.setBaseBranch(
        await resolveProject(command.project),
        command.branch
      )
    case "read_finish_report":
      return sourceControl.readFinishReport(
        await resolveProject(command.project)
      )
    case "merge_worktree":
      return sourceControl.mergeWorktree(await resolveProject(command.project))
  }
}
