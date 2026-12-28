import fs from "node:fs"
import path from "node:path"

import type { ExtensionHostContext } from "@workbench/extension-api"
import type { Extensions } from "@workbench/extensions"
import type { Command, HostMessage } from "@workbench/host-api"
import type { Sessions } from "@workbench/sessions"

export type ExtensionBroadcaster = {
  subscribe(listener: (message: HostMessage) => void): () => void
  broadcast(message: HostMessage): void
  hostContextFor(
    extensionId: string,
    send?: (message: HostMessage) => void
  ): ExtensionHostContext
}

/** What an Extension can ask of the Host besides telling its Clients. */
export type ExtensionAsks = Pick<
  ExtensionHostContext,
  "ask" | "seesImages" | "browse"
>

export function createExtensionBroadcaster(
  asks: ExtensionAsks
): ExtensionBroadcaster {
  const listeners = new Set<(message: HostMessage) => void>()
  const broadcast = (message: HostMessage) => {
    for (const listener of listeners) listener(message)
  }
  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    broadcast,
    hostContextFor(extensionId, send = broadcast) {
      return {
        ...asks,
        openView(sessionId, viewId, payload) {
          broadcast({
            type: "view_opened",
            sessionId,
            extensionId,
            viewId,
            ...(payload !== undefined ? { payload } : {}),
          })
        },
        emit(sessionId, event, payload) {
          send({
            type: "extension_event",
            sessionId,
            extensionId,
            event,
            ...(payload !== undefined ? { payload } : {}),
          })
        },
      }
    },
  }
}

export function sessionArtifactsDir(
  stateDir: string,
  sessionId: string
): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(sessionId)) throw new Error("Not a Session id")
  const root = fs.realpathSync(stateDir)
  const artifacts = path.join(root, "artifacts")
  const dir = path.join(artifacts, sessionId)
  for (const folder of [artifacts, dir]) {
    fs.mkdirSync(folder, { recursive: true })
    if (!fs.lstatSync(folder).isDirectory())
      throw new Error("Invalid Session Artifacts folder")
  }
  return dir
}

/** An Extension's own folder in the State Dir, across Sessions. */
export function extensionDataDir(stateDir: string, extensionId: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(extensionId))
    throw new Error("Not an Extension id")
  const dir = path.join(fs.realpathSync(stateDir), "extensions", extensionId)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export const EXTENSION_COMMANDS = new Set<Command["type"]>([
  "list_extensions",
  "set_extension_enabled",
  "set_extension_setting",
  "extension_request",
])

export async function runExtensions(
  command: Command,
  ctx: {
    extensions: Extensions
    broadcaster: ExtensionBroadcaster
    sessions: Sessions
    stateDir: string
    clientId: string
    send(message: HostMessage): void
    isOpen(): boolean
    resolveProject(project: string): Promise<string>
  }
) {
  switch (command.type) {
    case "list_extensions": {
      const project = await ctx.resolveProject(command.project)
      return { extensions: await ctx.extensions.list(project) }
    }
    case "set_extension_enabled": {
      const project = await ctx.resolveProject(command.project)
      const extensions = await ctx.extensions.setEnabled(
        project,
        command.extensionId,
        command.enabled
      )
      ctx.broadcaster.broadcast({
        type: "extensions_changed",
        project,
        extensions,
      })
      return { extensions }
    }
    case "set_extension_setting": {
      const project = await ctx.resolveProject(command.project)
      const extensions = await ctx.extensions.setSetting(
        project,
        command.extensionId,
        command.key,
        command.value
      )
      ctx.broadcaster.broadcast({
        type: "extensions_changed",
        project,
        extensions,
      })
      return { extensions }
    }
    case "extension_request": {
      const session = ctx.sessions.describe(command.sessionId)
      const projectPath = session.project
      const enabled =
        session.enabledExtensions ??
        (await ctx.extensions.toolsFor(projectPath)).enabledIds
      if (!enabled.includes(command.extensionId))
        throw new Error("Extension is not enabled for this Session")
      if (!ctx.isOpen()) throw new Error("Client disconnected")
      const result = await ctx.extensions.request(
        command.extensionId,
        command.action,
        command.payload,
        {
          clientId: ctx.clientId,
          sessionId: command.sessionId,
          project: projectPath,
          projectPath,
          artifactsDir: sessionArtifactsDir(ctx.stateDir, command.sessionId),
          dataDir: extensionDataDir(ctx.stateDir, command.extensionId),
          settings: await ctx.extensions.settingsFor(
            projectPath,
            command.extensionId
          ),
        },
        ctx.broadcaster.hostContextFor(command.extensionId, ctx.send)
      )
      return { result }
    }
  }
}
