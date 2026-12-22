import type {
  Command,
  CommandType,
  ModelChoice,
  NewAttachment,
  ResultOf,
  Waiting,
} from "@workbench/host-api"

/**
 * The Host API's commands as methods, each in the words of what it does.
 * A HostClient sends them, over its link to its Host.
 */
export abstract class HostCommands {
  /** Send a command and wait for the Host's answer. */
  abstract request<T extends CommandType>(
    command: Extract<Command, { type: T }>
  ): Promise<ResultOf<T>>

  /**
   * Open a Session in the Project at `project`, a folder on the Host, on
   * `model` or else the Default Model. With `prompt`, sends the first
   * Prompt in the same command.
   */
  async open(
    project: string,
    model?: ModelChoice,
    prompt?: { text: string; attachments?: NewAttachment[] }
  ) {
    const { sessionId } = await this.request({
      type: "open_session",
      project,
      model,
      ...(prompt ? { prompt } : {}),
    })
    return sessionId
  }

  /** Run a Session on `model` from its next model request. */
  async chooseModel(sessionId: string, model: ModelChoice) {
    return (await this.request({ type: "choose_model", sessionId, model }))
      .model
  }

  /** The Models there are to choose from, and the Default Model. */
  listModels() {
    return this.request({ type: "list_models" })
  }

  /** New Sessions run on `model`; open ones don't change. */
  async saveDefaultModel(model: ModelChoice) {
    await this.request({ type: "save_default_model", model })
  }

  /**
   * Ask a Session's Agent something, with what the Prompt carries. While it
   * works, the Prompt steers, or waits for the Run to settle if `waiting`
   * is "queue".
   */
  async prompt(
    sessionId: string,
    text: string,
    waiting?: Waiting,
    attachments?: NewAttachment[]
  ) {
    await this.request({
      type: "prompt",
      sessionId,
      text,
      waiting,
      ...(attachments?.length ? { attachments } : {}),
    })
  }

  /** An Attachment's content, base64, as the Host keeps it. */
  async readAttachment(sessionId: string, attachmentId: string) {
    return (
      await this.request({ type: "read_attachment", sessionId, attachmentId })
    ).data
  }

  /** Remove a Waiting Prompt before it is delivered. */
  async removePrompt(sessionId: string, promptId: string) {
    await this.request({ type: "remove_prompt", sessionId, promptId })
  }

  /** Stop a Session's Run. Its Waiting Prompts come back, in order. */
  async stopRun(sessionId: string) {
    return (await this.request({ type: "stop_run", sessionId })).returned
  }

  /** Answer the Question a Session's Agent waits on. The first answer wins. */
  async answerQuestion(sessionId: string, questionId: string, answer: string) {
    await this.request({
      type: "answer_question",
      sessionId,
      questionId,
      answer,
    })
  }

  /** Close the Question a Session's Agent waits on, giving it no answer. */
  async dismissQuestion(sessionId: string, questionId: string) {
    await this.request({ type: "dismiss_question", sessionId, questionId })
  }

  async listSessions() {
    return (await this.request({ type: "list_sessions" })).sessions
  }

  /** Name a Session. Its first Prompt no longer names it. */
  async renameSession(sessionId: string, name: string) {
    await this.request({ type: "rename_session", sessionId, name })
  }

  async pinSession(sessionId: string, pinned: boolean) {
    await this.request({ type: "pin_session", sessionId, pinned })
  }

  /** Archive a Session, stopping its Run and unpinning it; or restore it. */
  async archiveSession(sessionId: string, archived: boolean) {
    await this.request({ type: "archive_session", sessionId, archived })
  }

  /** Delete a Session from the Host for good. */
  async deleteSession(sessionId: string) {
    await this.request({ type: "delete_session", sessionId })
  }

  async archiveProject(project: string) {
    await this.request({ type: "archive_project", project })
  }

  /** Delete every Session in a Project. Its folder is never touched. */
  async deleteProject(project: string) {
    await this.request({ type: "delete_project", project })
  }

  /** Say a person read a Session: what it finished is no longer unread. */
  async readSession(sessionId: string) {
    await this.request({ type: "read_session", sessionId })
  }

  /** Fork a Session before its `promptIndex`-th Prompt into a new Session. */
  async forkSession(sessionId: string, promptIndex: number) {
    return (
      await this.request({ type: "fork_session", sessionId, promptIndex })
    ).sessionId
  }

  /** Clone a Session at its current end into a new Session. */
  async cloneSession(sessionId: string) {
    return (await this.request({ type: "clone_session", sessionId })).sessionId
  }

  /** Export a Session's Conversation as one self-contained HTML file. */
  exportSession(sessionId: string) {
    return this.request({ type: "export_session", sessionId })
  }

  async listProviders() {
    return (await this.request({ type: "list_providers" })).providers
  }

  /** A code the person pasted back from the provider's page. */
  async answerSignIn(signInId: string, code: string) {
    await this.request({ type: "answer_sign_in", signInId, code })
  }

  async cancelSignIn(signInId: string) {
    await this.request({ type: "cancel_sign_in", signInId })
  }

  async signOut(provider: string) {
    await this.request({ type: "sign_out", provider })
  }

  /** The Project Files in `project` that best match `query`, best first. */
  async findFiles(project: string, query: string) {
    return (await this.request({ type: "find_files", project, query })).files
  }

  /** The Skills a Session offers, by name. */
  async listSkills(sessionId: string) {
    return (await this.request({ type: "list_skills", sessionId })).skills
  }

  /** The Skills a new Session in `project` would offer, by name. */
  async listProjectSkills(project: string) {
    return (await this.request({ type: "list_project_skills", project })).skills
  }

  /** The Host's own skills folder, and every Skill in it, by name. */
  async listHostSkills() {
    return this.request({ type: "list_host_skills" })
  }

  /** Visible subfolders of `path` on the Host, or home when omitted. */
  listFolders(path?: string) {
    return this.request({
      type: "list_folders",
      ...(path ? { path } : {}),
    })
  }

  /** The current git branch of `project`, or null when not a git repo. */
  async projectBranch(project: string) {
    return (await this.request({ type: "project_branch", project })).branch
  }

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

  /**
   * Stop the Host (the Stop command). It answers before it goes, and then
   * the link is lost: `close()` this Client after.
   */
  async stopHost() {
    await this.request({ type: "stop_host" })
  }
}
