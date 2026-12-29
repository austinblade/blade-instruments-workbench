import { randomUUID } from "node:crypto"
import { realpath } from "node:fs/promises"
import type { AddressInfo } from "node:net"

import { createAccounts } from "@workbench/accounts"
import type { AgentRuntime } from "@workbench/agent-runtime"
import { createExtensions } from "@workbench/extensions"
import { createGitRepository } from "@workbench/git"
import { createProcessRunner } from "@workbench/processes-node"
import { hostFolders, projectFiles } from "@workbench/project-files"
import { createProjectSettings } from "@workbench/projects"
import { createSessions, type Clock } from "@workbench/sessions"
import { createSourceControl } from "@workbench/source-control"
import type { ProcessRunner } from "@workbench/sandbox"
import { createTerminals } from "@workbench/terminals"

import { attachmentFiles } from "./attachment-files.ts"
import { baseBranchesFile } from "./base-branches.ts"
import { createHostBrowsers } from "./browsers.ts"
import { contextBudgetFile } from "./context-budget.ts"
import { defaultModelFile } from "./default-model.ts"
import { namingFile, suggestingFile } from "./switches.ts"
import { eventLogFiles } from "./event-logs.ts"
import { createExtensionBroadcaster } from "./extensions-api.ts"
import {
  extensionsSettingsFile,
  extensionValuesFile,
} from "./extensions-store.ts"
import { extensionTools } from "./extensions-tools.ts"
import { registeredExtensions } from "./registry.ts"
import { hostApi } from "./host-api.ts"
import { projectResolver } from "./projects.ts"
import { createHostServer } from "./server.ts"
import { hostAgentsIn } from "./agents.ts"
import { hostSkillsIn } from "./skills.ts"
import { hostSandbox, type HostSandbox } from "./sandbox.ts"
import { createShellRunner } from "./terminals-shell.ts"
import { pairingToken } from "@workbench/local-host"
import { HOST_API_PATH, serveHostApi } from "./websocket.ts"

export type StartOptions = {
  /** The State Dir (CONTEXT.md). */
  stateDir: string
  /** The home `~` means in a Project's path. */
  home: string
  /** The Agent Runtime's Adapter, chosen by whoever starts the Host. */
  runtime: AgentRuntime
  /** Release the Runtime's children after disconnecting all Clients. */
  closeRuntime?: () => Promise<unknown>
  /** The built Workbench. */
  webDir: string
  /** On 127.0.0.1; 0 takes a free one. */
  port?: number
  /** The Version it reports (CONTEXT.md). */
  version: string
  /** The time, and its timers; the system's if absent. */
  clock?: Clock
  /** Whether it sandboxes its Agents (sandbox.ts); not, if absent. */
  sandbox?: HostSandbox
  /**
   * The Host's one Process Runner, the one its Agent Runtime was given;
   * an unsandboxed one if absent.
   */
  runner?: ProcessRunner
}

/** The system's clock. */
const systemClock: Clock = {
  now: Date.now,
  after: (ms, call) => {
    const timer = setTimeout(call, ms)
    return () => clearTimeout(timer)
  },
}

export type StartedHost = {
  origin: string
  epoch: string
  token: string
  /** The Host API's address for a Client, with the Pairing token. */
  apiUrl: string
  /** The Workbench's address, paired. */
  workbenchUrl: string
  /** Settles once a Client has sent the Stop command, and the Host closed. */
  stopped: Promise<void>
  close(): Promise<void>
}

/**
 * The composition root: the sessions and accounts contexts on the chosen
 * Agent Runtime, a Project's files through git or its folder, the Skills
 * and Named Agents in the State Dir and each Project's, the Host API
 * over them, and the server that carries it and
 * the Workbench. A new Epoch each time: the Sessions kept in the State Dir
 * come back, but their Sequences start again (adr/0001, adr/0010).
 */
export async function startHost(options: StartOptions): Promise<StartedHost> {
  const epoch = randomUUID().slice(0, 8)
  const skills = hostSkillsIn(options.stateDir)
  const agents = hostAgentsIn(options.stateDir)
  const browsers = createHostBrowsers()
  const broadcaster = createExtensionBroadcaster({
    browse: browsers.browse,
    ask: (id, question, signal) => sessions.ask(id, question, signal),
    seesImages: async (sessionId) => {
      const { model } = sessions.describe(sessionId)
      const { models } = await sessions.models()
      return models.some(
        ({ providerId, id, images }) =>
          images && providerId === model?.providerId && id === model.modelId
      )
    },
  })
  const sandbox =
    options.sandbox ??
    hostSandbox(
      { mode: "none" },
      { stateDir: options.stateDir, home: options.home }
    )
  const runtime = sandbox.guard(options.runtime)
  const runner = options.runner ?? createProcessRunner()
  const repository = createGitRepository(runner)
  const projectKey = async (folder: string) =>
    (await repository.commonDir(folder)) ?? realpath(folder)
  const extensions = createExtensions({
    extensions: registeredExtensions(),
    store: createProjectSettings({
      store: extensionsSettingsFile(options.stateDir),
      projectKey,
    }),
    values: extensionValuesFile(options.stateDir, projectKey),
  })
  const sourceControl = createSourceControl({
    repository,
    baseBranches: baseBranchesFile(options.stateDir),
  })
  const sessions = createSessions({
    agents: runtime,
    clock: options.clock ?? systemClock,
    defaults: defaultModelFile(options.stateDir),
    suggesting: suggestingFile(options.stateDir),
    naming: namingFile(options.stateDir),
    context: contextBudgetFile(options.stateDir),
    store: eventLogFiles(options.stateDir),
    attachments: attachmentFiles(options.stateDir),
    skills: skills.catalog,
    namedAgents: agents.catalog,
    tools: extensionTools(
      extensions,
      broadcaster,
      options.stateDir,
      // A Run starts with a Prompt, which makes the Session active.
      (id) => `${id}@${sessions.describe(id).activeAt}`
    ),
    worktrees: { of: (folder) => repository.worktreeOf(folder) },
    worktreeNames: {
      name: (folder, name) => sourceControl.nameWorktree(folder, name),
    },
    subagentWorktrees: {
      open: (folder, name) =>
        sourceControl.createSubagentWorktree(folder, name),
      merge: (path, into, message) =>
        sourceControl.mergeSubagentWorktree(path, into, message),
    },
    folders: { real: (folder) => realpath(folder) },
    sandboxes: {
      of: (folder, id) => sandbox.of(folder, runtime.reaches(id)),
    },
    onDrop: (id) => extensions.closeSession(id),
    epoch,
  })
  const accounts = createAccounts({ providers: runtime })
  let stop = () => {}
  const terminals = createTerminals({
    runner: createShellRunner({ runner, home: options.home }),
  })
  const endpoint = hostApi({
    sessions,
    accounts,
    projectFolder: projectFiles({ runner }),
    hostFolders: hostFolders({ home: options.home, runner }),
    skills,
    agents,
    sourceControl,
    terminals,
    extensions,
    broadcaster,
    browsers,
    stateDir: options.stateDir,
    epoch,
    resolveProject: projectResolver(options.home),
    stop: () => stop(),
  })
  const token = pairingToken(options.stateDir)
  const server = createHostServer({
    webDir: options.webDir,
    version: options.version,
  })
  const sockets = serveHostApi(server, endpoint, token)
  await new Promise<void>((listening) =>
    server.listen(options.port ?? 0, "127.0.0.1", listening)
  )
  const { port } = server.address() as AddressInfo
  const origin = `http://127.0.0.1:${port}`
  // Every Client is let go at once: an open socket would hold the server,
  // and its Client would never learn the Host is gone.
  let closing: Promise<void> | undefined
  const close = () =>
    (closing ??= (async () => {
      await new Promise<void>((closed) => {
        for (const client of sockets.clients) client.terminate()
        server.closeAllConnections()
        server.close(() => closed())
      })
      sessions.close()
      extensions.close()
      await terminals.stopAll()
      await options.closeRuntime?.()
    })())
  const stopped = new Promise<void>((done, failed) => {
    stop = () => void close().then(done, failed)
  })
  return {
    origin,
    epoch,
    token,
    apiUrl: `ws://127.0.0.1:${port}${HOST_API_PATH}?token=${token}`,
    workbenchUrl: `${origin}/#token=${token}`,
    stopped,
    close,
  }
}
