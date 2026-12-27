import type { Command, CommandType, ResultOf } from "@workbench/host-api"

/**
 * The Host API's commands on a Project's folder and the Host's own:
 * source control, Terminals and Extensions, as methods. HostCommands
 * adds the Sessions' to them.
 */
export abstract class WorkspaceCommands {
  /** Send a command and wait for the Host's answer. */
  abstract request<T extends CommandType>(
    command: Extract<Command, { type: T }>
  ): Promise<ResultOf<T>>

  /** Read staged and unstaged Changes for a Project folder. */
  readChanges(project: string) {
    return this.request({ type: "read_changes", project })
  }

  /** Read old and new contents of one changed file. */
  readFileDiff(project: string, path: string, staged: boolean) {
    return this.request({ type: "read_file_diff", project, path, staged })
  }

  /** Stage files (empty array stages all). */
  stageFiles(project: string, paths: string[]) {
    return this.request({ type: "stage_files", project, paths })
  }

  /** Unstage files (empty array unstages all). */
  unstageFiles(project: string, paths: string[]) {
    return this.request({ type: "unstage_files", project, paths })
  }

  /** Discard unstaged changes and untracked files (empty array discards all). */
  discardFiles(project: string, paths: string[]) {
    return this.request({ type: "discard_files", project, paths })
  }

  /** Commit staged Changes with hooks running. */
  commitChanges(project: string, message: string) {
    return this.request({ type: "commit_changes", project, message })
  }

  /** List local branches and the currently checked-out branch for a Project. */
  listBranches(project: string) {
    return this.request({ type: "list_branches", project })
  }

  /** Switch a Project's working tree to `branch`. */
  checkoutBranch(project: string, branch: string) {
    return this.request({ type: "checkout_branch", project, branch })
  }

  /** Create a linked Worktree for a Project on `branch` (or a generated name). */
  createWorktree(project: string, branch?: string, from?: string) {
    return this.request({
      type: "create_worktree",
      project,
      ...(branch ? { branch } : {}),
      ...(from ? { from } : {}),
    })
  }

  /** Resolve a repository's Base Branch offline. */
  readBaseBranch(project: string) {
    return this.request({ type: "read_base_branch", project })
  }

  /** Remember or clear (null) a repository's Base Branch override. */
  setBaseBranch(project: string, branch: string | null) {
    return this.request({ type: "set_base_branch", project, branch })
  }

  /** Check whether a Worktree is ready to merge into its Base Branch. */
  readFinishReport(project: string) {
    return this.request({ type: "read_finish_report", project })
  }

  /** Merge a Worktree into its Base Branch, or abort cleanly on conflict. */
  mergeWorktree(project: string) {
    return this.request({ type: "merge_worktree", project })
  }

  /** List Terminals kept by the Host for a Project. */
  async listTerminals(project: string) {
    return (await this.request({ type: "list_terminals", project })).terminals
  }

  /** Open a new interactive Terminal in `project` (or `cwd`). */
  async openTerminal(
    project: string,
    options?: { cwd?: string; cols?: number; rows?: number }
  ) {
    return (
      await this.request({
        type: "open_terminal",
        project,
        ...(options?.cwd ? { cwd: options.cwd } : {}),
        ...(options?.cols ? { cols: options.cols } : {}),
        ...(options?.rows ? { rows: options.rows } : {}),
      })
    ).terminal
  }

  /** Attach to a Terminal's live output stream and receive its scrollback. */
  attachTerminal(terminalId: string) {
    return this.request({ type: "attach_terminal", terminalId })
  }

  /** Stop receiving live output from a Terminal (leaves the shell running). */
  detachTerminal(terminalId: string) {
    return this.request({ type: "detach_terminal", terminalId })
  }

  /** Write input bytes to a running Terminal. */
  writeTerminal(terminalId: string, data: string) {
    return this.request({ type: "write_terminal", terminalId, data })
  }

  /** Resize a running Terminal. */
  resizeTerminal(terminalId: string, cols: number, rows: number) {
    return this.request({ type: "resize_terminal", terminalId, cols, rows })
  }

  /** Stop and remove a Terminal on the Host. */
  closeTerminal(terminalId: string) {
    return this.request({ type: "close_terminal", terminalId })
  }

  /** Rename a Terminal's tab label on the Host. */
  async renameTerminal(terminalId: string, title: string) {
    return (await this.request({ type: "rename_terminal", terminalId, title }))
      .terminal
  }

  /** Reorder a Project's Terminals on the Host. */
  async reorderTerminals(project: string, terminalIds: string[]) {
    return (
      await this.request({
        type: "reorder_terminals",
        project,
        terminalIds,
      })
    ).terminals
  }

  /** List Extensions and whether each is Enabled for a Project. */
  async listExtensions(project: string) {
    return (await this.request({ type: "list_extensions", project })).extensions
  }

  /** Enable or disable an Extension for a Project (applies to new Sessions). */
  async setExtensionEnabled(
    project: string,
    extensionId: string,
    enabled: boolean
  ) {
    return (
      await this.request({
        type: "set_extension_enabled",
        project,
        extensionId,
        enabled,
      })
    ).extensions
  }

  /** Choose an Extension Setting for a Project; null resets it. */
  async setExtensionSetting(
    project: string,
    extensionId: string,
    key: string,
    value: string | null
  ) {
    return (
      await this.request({
        type: "set_extension_setting",
        project,
        extensionId,
        key,
        value,
      })
    ).extensions
  }

  /** Send a message-only request to an Extension's Host Part. */
  async extensionRequest(
    sessionId: string,
    extensionId: string,
    action: string,
    payload?: unknown
  ) {
    return (
      await this.request({
        type: "extension_request",
        sessionId,
        extensionId,
        action,
        ...(payload !== undefined ? { payload } : {}),
      })
    ).result
  }
}
