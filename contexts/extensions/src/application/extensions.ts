import type {
  AgentToolCall,
  AgentToolDefinition,
  AgentToolResult,
  ExtensionHostContext,
  ExtensionHostPart,
  ExtensionRequestContext,
} from "@workbench/extension-api"
import type { ExtensionInfo, SessionId } from "@workbench/host-api"

import type { ExtensionSettingsStore } from "./ports/index.ts"

export type ExtensionsPorts = {
  readonly extensions: readonly ExtensionHostPart[]
  readonly store: ExtensionSettingsStore
}

export type Extensions = {
  /** Every registered Extension, with whether it is Enabled for `project`. */
  list(project: string): Promise<ExtensionInfo[]>
  /** Enable or disable `extensionId` for `project`. Returns the updated list. */
  setEnabled(
    project: string,
    extensionId: string,
    enabled: boolean
  ): Promise<ExtensionInfo[]>
  /** The Agent Tools of every Extension currently Enabled for `project`. */
  toolsFor(
    project: string,
    enabledIds?: readonly string[]
  ): Promise<{
    tools: AgentToolDefinition[]
    enabledIds: string[]
  }>
  /** The Extension id that owns `toolName`, if any. */
  ownerOfTool(toolName: string): string | undefined
  /** Invoke the Extension Host Part that owns `call.toolName`. */
  callTool(
    call: AgentToolCall,
    host: ExtensionHostContext
  ): Promise<AgentToolResult>
  /** Route a Web Part request to its Extension's Host Part. */
  request(
    extensionId: string,
    action: string,
    payload: unknown,
    ctx: ExtensionRequestContext,
    host: ExtensionHostContext
  ): Promise<unknown>
  /** Notify all Extensions that a Session closed. */
  closeSession(sessionId: SessionId): void
  closeClient(clientId: string): void
  /** Release resources held by all Extensions when the Host stops. */
  close(): void
}

function toInfo(ext: ExtensionHostPart, enabled: boolean): ExtensionInfo {
  const { manifest } = ext
  return {
    id: manifest.id,
    name: manifest.name,
    description: manifest.description,
    enabled,
    enabledByDefault: manifest.enabledByDefault,
    views: manifest.views.map((v) => ({ id: v.id, label: v.label })),
    tools: manifest.tools.map((t) => t.name),
  }
}

export function createExtensions({
  extensions,
  store,
}: ExtensionsPorts): Extensions {
  const byId = new Map<string, ExtensionHostPart>()
  const byTool = new Map<string, ExtensionHostPart>()
  for (const ext of extensions) {
    byId.set(ext.manifest.id, ext)
    for (const tool of ext.manifest.tools) byTool.set(tool.name, ext)
  }

  async function resolveOverrides(project: string) {
    return store.read(project)
  }

  function isEnabled(
    ext: ExtensionHostPart,
    overrides: Readonly<Record<string, boolean>>
  ) {
    const explicit = overrides[ext.manifest.id]
    return typeof explicit === "boolean"
      ? explicit
      : ext.manifest.enabledByDefault
  }

  return {
    async list(project) {
      const overrides = await resolveOverrides(project)
      return extensions.map((ext) => toInfo(ext, isEnabled(ext, overrides)))
    },

    async setEnabled(project, extensionId, enabled) {
      if (!byId.has(extensionId))
        throw new Error(`Unknown Extension: ${extensionId}`)
      await store.write(project, extensionId, enabled)
      const next = await resolveOverrides(project)
      return extensions.map((ext) => toInfo(ext, isEnabled(ext, next)))
    },

    async toolsFor(project, enabledIds) {
      const overrides = enabledIds ? {} : await resolveOverrides(project)
      const enabled = extensions.filter((ext) =>
        enabledIds
          ? enabledIds.includes(ext.manifest.id)
          : isEnabled(ext, overrides)
      )
      return {
        tools: enabled.flatMap((ext) => ext.manifest.tools),
        enabledIds: enabled.map((ext) => ext.manifest.id),
      }
    },

    ownerOfTool(toolName) {
      return byTool.get(toolName)?.manifest.id
    },

    async callTool(call, host) {
      const ext = byTool.get(call.toolName)
      if (!ext?.callTool) {
        return {
          text: `Unknown Agent Tool: ${call.toolName}`,
          isError: true,
        }
      }
      return ext.callTool(call, host)
    },

    async request(extensionId, action, payload, ctx, host) {
      const ext = byId.get(extensionId)
      if (!ext) throw new Error(`Unknown Extension: ${extensionId}`)
      if (!ext.handleRequest)
        throw new Error(`Extension "${extensionId}" does not handle requests`)
      return ext.handleRequest(action, payload, ctx, host)
    },

    closeSession(sessionId) {
      for (const ext of extensions) ext.closeSession?.(sessionId)
    },

    closeClient(clientId) {
      for (const ext of extensions) ext.closeClient?.(clientId)
    },

    close() {
      for (const ext of extensions) ext.close?.()
    },
  }
}
