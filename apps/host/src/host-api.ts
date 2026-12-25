import {
  ClientMessage,
  type Command,
  type HostEndpoint,
  type HostMessage,
} from "@workbench/host-api"
import type { Accounts } from "@workbench/accounts"
import type { Extensions } from "@workbench/extensions"
import {
  browseFolders,
  findFiles,
  projectBranch,
  type HostFolders,
  type ProjectFolder,
} from "@workbench/projects"
import type { Hold, Sessions } from "@workbench/sessions"
import type { SourceControl } from "@workbench/source-control"
import type { Terminals } from "@workbench/terminals"

import {
  EXTENSION_COMMANDS,
  runExtensions,
  type ExtensionBroadcaster,
} from "./extensions-api.ts"
import type { HostAgents } from "./agents.ts"
import type { HostSkills } from "./skills.ts"
import { runSourceControl } from "./source-control-api.ts"
import { runTerminals, TERMINAL_COMMANDS } from "./terminals-api.ts"

export type HostApiOptions = {
  sessions: Sessions
  accounts: Accounts
  /** Lists a Project's files, for finding one by name. */
  projectFolder: ProjectFolder
  /** Browses folders on the Host and reads a Project's git branch. */
  hostFolders: HostFolders
  /** The Host's own Skills, in its skills folder. */
  skills: Pick<HostSkills, "folder" | "list" | "forProject">
  /** The Host's own Named Agents, in its agents folder. */
  agents: Pick<HostAgents, "folder" | "list" | "forProject">
  /** Source control operations over a Project's git repository. */
  sourceControl: SourceControl
  /** Interactive Terminals kept by the Host per Project. */
  terminals: Terminals
  extensions: Extensions
  broadcaster: ExtensionBroadcaster
  stateDir: string
  epoch: string
  /** A Project's folder as a Client named it, as an absolute path; or throw. */
  resolveProject(path: string): Promise<string>
  /** Stop this Host, once the Stop command's answer is on its way. */
  stop(): void
}

type Send = (message: HostMessage) => void

/**
 * The Host API, served to each connected Client: commands in, answers,
 * Events, the Session list and the Model Providers out. Closing a
 * connection detaches it from every Session, which runs on, and cancels the
 * Sign-ins it started.
 */
export function hostApi(options: HostApiOptions): HostEndpoint {
  let nextClient = 0
  return {
    connect(send) {
      const clientId = String(++nextClient)
      const attached = new Map<string, Hold>()
      const attachedTerminals = new Map<string, () => void>()
      const signingIn = new Set<string>()
      let open = true
      const sendOpen: Send = (message) => open && send(message)
      send({ type: "hello", epoch: options.epoch })
      send({ type: "sessions", sessions: options.sessions.list() })
      const unwatch = options.sessions.watch((sessions) =>
        send({ type: "sessions", sessions })
      )
      void options.accounts.list().then(
        (providers) => sendOpen({ type: "providers", providers }),
        () => {}
      )
      const unwatchExtensions = options.broadcaster.subscribe(sendOpen)
      const unwatchAccounts = options.accounts.watch((providers) =>
        send({ type: "providers", providers })
      )
      return {
        receive(raw) {
          const parsed = ClientMessage.safeParse(raw)
          if (!parsed.success) {
            const id = (raw as { id?: unknown })?.id
            if (typeof id === "number")
              send({ type: "failed", id, error: "Not a Host API command" })
            return
          }
          const { id, command } = parsed.data
          run(command, {
            ...options,
            send: sendOpen,
            clientId,
            isOpen: () => open,
            attached,
            attachedTerminals,
            signingIn,
          }).then(
            (result) => {
              if (result !== undefined) send({ type: "reply", id, result })
            },
            (error: Error) => send({ type: "failed", id, error: error.message })
          )
        },
        close() {
          open = false
          unwatch()
          unwatchAccounts()
          unwatchExtensions()
          options.extensions.closeClient(clientId)
          for (const id of signingIn) {
            try {
              options.accounts.cancel(id)
            } catch {
              // It had ended.
            }
          }
          for (const hold of attached.values()) hold.detach()
          attached.clear()
          for (const detach of attachedTerminals.values()) detach()
          attachedTerminals.clear()
        },
      }
    },
  }
}

type Context = HostApiOptions & {
  send: Send
  clientId: string
  isOpen(): boolean
  attached: Map<string, Hold>
  attachedTerminals: Map<string, () => void>
  /** The Sign-ins this connection started, by id. */
  signingIn: Set<string>
}

const ACCOUNT_COMMANDS = new Set<Command["type"]>([
  "list_providers",
  "sign_in",
  "answer_sign_in",
  "cancel_sign_in",
  "sign_out",
])

/** What a person does within a Session's Run. */
const RUN_COMMANDS = new Set<Command["type"]>([
  "prompt",
  "read_attachment",
  "remove_prompt",
  "stop_run",
  "answer_question",
  "dismiss_question",
])

/** How a person keeps their Sessions: names, pins, archives and deletes. */
const LISTING_COMMANDS = new Set<Command["type"]>([
  "rename_session",
  "pin_session",
  "archive_session",
  "delete_session",
  "archive_project",
  "delete_project",
  "read_session",
  "fork_session",
  "clone_session",
  "export_session",
])

const PROJECT_COMMANDS = new Set<Command["type"]>([
  "find_files",
  "list_project_skills",
  "list_project_agents",
  "list_folders",
  "project_branch",
])

const SOURCE_CONTROL_COMMANDS = new Set<Command["type"]>([
  "read_changes",
  "read_file_diff",
  "stage_files",
  "unstage_files",
  "discard_files",
  "commit_changes",
  "create_worktree",
  "read_base_branch",
  "set_base_branch",
  "read_finish_report",
  "merge_worktree",
  "list_branches",
  "checkout_branch",
])

function run(command: Command, context: Context) {
  if (EXTENSION_COMMANDS.has(command.type))
    return runExtensions(command, context)
  if (TERMINAL_COMMANDS.has(command.type)) return runTerminals(command, context)
  if (SOURCE_CONTROL_COMMANDS.has(command.type))
    return runSourceControl(
      command,
      context.sourceControl,
      context.resolveProject
    )
  if (PROJECT_COMMANDS.has(command.type)) return runProjects(command, context)
  if (command.type === "list_skills")
    return context.sessions.skills(command.sessionId).then((skills) => ({
      skills,
    }))
  if (command.type === "list_host_skills")
    return context.skills.list().then((skills) => ({
      folder: context.skills.folder,
      skills,
    }))
  if (command.type === "list_host_agents")
    return context.agents.list().then((agents) => ({
      folder: context.agents.folder,
      agents,
    }))
  if (ACCOUNT_COMMANDS.has(command.type)) return runAccounts(command, context)
  if (RUN_COMMANDS.has(command.type)) return runRun(command, context)
  if (LISTING_COMMANDS.has(command.type)) return runListing(command, context)
  return runSessions(command, context)
}

async function runAccounts(command: Command, context: Context) {
  const { accounts, send, signingIn } = context
  switch (command.type) {
    case "list_providers":
      return { providers: await accounts.list() }
    case "sign_in": {
      const signIn = accounts.signIn(command.provider, command.using, (s) =>
        send({ type: "sign_in", signIn: s })
      )
      signingIn.add(signIn.id)
      return { signIn }
    }
    case "answer_sign_in":
      accounts.answer(command.signInId, command.code)
      return {}
    case "cancel_sign_in":
      accounts.cancel(command.signInId)
      return {}
    case "sign_out":
      await accounts.signOut(command.provider)
      return {}
  }
}

async function runRun(command: Command, { sessions }: Context) {
  switch (command.type) {
    case "prompt":
      await sessions.prompt(
        command.sessionId,
        command.text,
        command.waiting,
        command.attachments
      )
      return {}
    case "read_attachment":
      return {
        data: sessions.readAttachment(command.sessionId, command.attachmentId),
      }
    case "remove_prompt":
      await sessions.removePrompt(command.sessionId, command.promptId)
      return {}
    case "stop_run":
      return { returned: await sessions.stopRun(command.sessionId) }
    case "answer_question":
      await sessions.answerQuestion(
        command.sessionId,
        command.questionId,
        command.answer
      )
      return {}
    case "dismiss_question":
      await sessions.dismissQuestion(command.sessionId, command.questionId)
      return {}
  }
}

async function runListing(command: Command, { sessions }: Context) {
  switch (command.type) {
    case "rename_session":
      sessions.rename(command.sessionId, command.name)
      return {}
    case "pin_session":
      sessions.pin(command.sessionId, command.pinned)
      return {}
    case "archive_session":
      await sessions.archive(command.sessionId, command.archived)
      return {}
    case "delete_session":
      await sessions.delete(command.sessionId)
      return {}
    case "archive_project":
      await sessions.archiveProject(command.project)
      return {}
    case "delete_project":
      await sessions.deleteProject(command.project)
      return {}
    case "read_session":
      sessions.read(command.sessionId)
      return {}
    case "fork_session": {
      const forked = await sessions.fork(command.sessionId, command.promptIndex)
      return { sessionId: forked.id }
    }
    case "clone_session": {
      const cloned = await sessions.clone(command.sessionId)
      return { sessionId: cloned.id }
    }
    case "export_session":
      return sessions.exportHtml(command.sessionId)
  }
}

/** What a person asks of a Project's folder or the Host's folders. */
async function runProjects(command: Command, context: Context) {
  switch (command.type) {
    case "find_files": {
      const project = await context.resolveProject(command.project)
      return {
        files: await findFiles(context.projectFolder, project, command.query),
      }
    }
    case "list_project_skills": {
      const project = await context.resolveProject(command.project)
      return { skills: await context.skills.forProject(project) }
    }
    case "list_project_agents": {
      const project = await context.resolveProject(command.project)
      return { agents: await context.agents.forProject(project) }
    }
    case "list_folders":
      return browseFolders(context.hostFolders, command.path)
    case "project_branch": {
      const project = await context.resolveProject(command.project)
      return { branch: await projectBranch(context.hostFolders, project) }
    }
  }
}

async function runSessions(command: Command, context: Context) {
  const { sessions, send, attached } = context
  switch (command.type) {
    case "open_session": {
      const project = await context.resolveProject(command.project)
      const opened = await sessions.open(project, command.model, command.agent)
      if (command.prompt) {
        await sessions.prompt(
          opened.id,
          command.prompt.text,
          undefined,
          command.prompt.attachments
        )
      }
      return { sessionId: opened.id }
    }
    case "choose_model":
      return {
        model: await sessions.chooseModel(command.sessionId, command.model),
      }
    case "list_models":
      return sessions.models()
    case "save_default_model":
      sessions.saveDefaultModel(command.model)
      return {}
    case "read_suggesting":
      return { on: sessions.suggesting() }
    case "set_suggesting":
      sessions.setSuggesting(command.on)
      return {}
    case "list_sessions":
      return { sessions: sessions.list() }
    case "attach": {
      const { sessionId, from } = command
      attached.get(sessionId)?.detach()
      const hold = sessions.attach(sessionId, from, (event) =>
        send({ type: "event", event })
      )
      attached.set(sessionId, hold)
      return hold.catchUp
    }
    case "detach":
      attached.get(command.sessionId)?.detach()
      attached.delete(command.sessionId)
      return {}
    case "stop_host":
      // After this turn, so the answer is sent before the sockets go.
      setTimeout(context.stop, 0)
      return {}
  }
}
