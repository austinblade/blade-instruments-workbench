import type { ModelChoice, NewAttachment, Waiting } from "@workbench/host-api"

import { WorkspaceCommands } from "./workspace-commands.ts"

/**
 * The Host API's commands as methods, each in the words of what it does.
 * A HostClient sends them, over its link to its Host.
 */
export abstract class HostCommands extends WorkspaceCommands {
  /**
   * Open a Session in the Project at `project`, a folder on the Host, on
   * `model` or else its `agent`'s or the Default Model. With `agent`, its
   * Agent is that Named Agent. With `prompt`, sends the first Prompt in the
   * same command.
   */
  async open(
    project: string,
    model?: ModelChoice,
    prompt?: { text: string; attachments?: NewAttachment[] },
    agent?: string
  ) {
    const { sessionId } = await this.request({
      type: "open_session",
      project,
      model,
      ...(prompt ? { prompt } : {}),
      ...(agent ? { agent } : {}),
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

  /** Whether the Host suggests a next Prompt when a Run settles. */
  async suggesting() {
    return (await this.request({ type: "read_suggesting" })).on
  }

  /** Turn Suggest a next Prompt on or off, for every Client. */
  async setSuggesting(on: boolean) {
    await this.request({ type: "set_suggesting", on })
  }

  /** Whether the Host gives a Session a Title when a Run settles. */
  async naming() {
    return (await this.request({ type: "read_naming" })).on
  }

  /** Turn Name Sessions automatically on or off, for every Client. */
  async setNaming(on: boolean) {
    await this.request({ type: "set_naming", on })
  }

  /** The Context Budget, and whether new Sessions compact automatically. */
  contextSettings() {
    return this.request({ type: "context_settings" })
  }

  /** Every Model compacts at `budget` tokens, or 80% of its window if less. */
  async setContextBudget(budget: number | null) {
    await this.request({ type: "set_context_budget", budget })
  }

  /** `model` compacts at its own `budget`, never more than its window. */
  async setModelBudget(
    model: Pick<ModelChoice, "providerId" | "modelId">,
    budget: number | null
  ) {
    const { providerId, modelId } = model
    await this.request({
      type: "set_model_budget",
      providerId,
      modelId,
      budget,
    })
  }

  /** Whether a Session compacts automatically; every new one's without one. */
  async compactAutomatically(on: boolean, sessionId?: string) {
    await this.request({
      type: "compact_automatically",
      on,
      ...(sessionId && { sessionId }),
    })
  }

  /** Compact a Session's context now, or once its current turn ends. */
  async compact(sessionId: string) {
    await this.request({ type: "compact", sessionId })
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

  /** The Named Agents a new Session in `project` would offer, by name. */
  async listProjectAgents(project: string) {
    return (await this.request({ type: "list_project_agents", project })).agents
  }

  /** The Host's own agents folder, and every Named Agent in it, by name. */
  async listHostAgents() {
    return this.request({ type: "list_host_agents" })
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

  /**
   * Stop the Host (the Stop command). It answers before it goes, and then
   * the link is lost: `close()` this Client after.
   */
  async stopHost() {
    await this.request({ type: "stop_host" })
  }
}
