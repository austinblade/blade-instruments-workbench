import type {
  AgentToolCall,
  AgentToolDefinition,
  AgentToolResult,
  ExtensionHostContext,
  ExtensionHostPart,
  ExtensionRequestContext,
} from "@workbench/extension-api"
import type { ExtensionInfo, SessionId } from "@workbench/host-api"

import { projectFolder, SettingRefusal } from "../domain/settings.ts"
import type {
  ExtensionSettingsStore,
  ExtensionValuesStore,
} from "./ports/index.ts"

export type ExtensionsPorts = {
  readonly extensions: readonly ExtensionHostPart[]
  readonly store: ExtensionSettingsStore
  /** Where Setting values are kept; none chosen, all defaults, if absent. */
  readonly values?: ExtensionValuesStore
}

type Values = Readonly<Record<string, Readonly<Record<string, string>>>>

export type Extensions = {
  /** Every registered Extension, with whether it is Enabled for `project`. */
  list(project: string): Promise<ExtensionInfo[]>
  /** Enable or disable `extensionId` for `project`. Returns the updated list. */
  setEnabled(
    project: string,
    extensionId: string,
    enabled: boolean
  ): Promise<ExtensionInfo[]>
  /** Choose an Extension Setting for `project`; null resets it. */
  setSetting(
    project: string,
    extensionId: string,
    key: string,
    value: string | null
  ): Promise<ExtensionInfo[]>
  /** An Extension's Settings for `project`, each chosen or its default. */
  settingsFor(
    project: string,
    extensionId: string
  ): Promise<Readonly<Record<string, string>>>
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
  /** How long a call to `toolName` may take, if its Extension says. */
  timeLimitOf(toolName: string): number | undefined
  /** Invoke the Extension Host Part that owns `call.toolName`. */
  callTool(
    call: AgentToolCall,
    host: ExtensionHostContext,
    signal: AbortSignal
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

function settingsOf(ext: ExtensionHostPart, values: Values) {
  const chosen = values[ext.manifest.id] ?? {}
  return (ext.manifest.settings ?? []).map((setting) => ({
    ...setting,
    value: chosen[setting.key] ?? setting.default,
  }))
}

function toInfo(
  ext: ExtensionHostPart,
  enabled: boolean,
  values: Values
): ExtensionInfo {
  const { manifest } = ext
  return {
    id: manifest.id,
    name: manifest.name,
    description: manifest.description,
    enabled,
    enabledByDefault: manifest.enabledByDefault,
    views: manifest.views.map((v) => ({ id: v.id, label: v.label })),
    tools: manifest.tools.map((t) => t.name),
    settings: settingsOf(ext, values),
  }
}

export function createExtensions({
  extensions,
  store,
  values,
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

  async function infos(project: string) {
    const [overrides, chosen] = await Promise.all([
      resolveOverrides(project),
      values?.read(project) ?? {},
    ])
    return extensions.map((ext) =>
      toInfo(ext, isEnabled(ext, overrides), chosen)
    )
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
    list: infos,

    async setEnabled(project, extensionId, enabled) {
      if (!byId.has(extensionId))
        throw new Error(`Unknown Extension: ${extensionId}`)
      await store.write(project, extensionId, enabled)
      return infos(project)
    },

    async setSetting(project, extensionId, key, value) {
      const setting = byId
        .get(extensionId)
        ?.manifest.settings?.find((s) => s.key === key)
      if (!setting)
        throw new SettingRefusal(`Unknown Setting: ${extensionId} ${key}`)
      if (!values) throw new SettingRefusal("This Host keeps no Settings.")
      await values.write(
        project,
        extensionId,
        key,
        value === null ? null : projectFolder(value)
      )
      return infos(project)
    },

    async settingsFor(project, extensionId) {
      const ext = byId.get(extensionId)
      if (!ext) return {}
      const chosen = (await values?.read(project)) ?? {}
      return Object.fromEntries(
        settingsOf(ext, chosen).map((s) => [s.key, s.value])
      )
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

    timeLimitOf(toolName) {
      return byTool
        .get(toolName)
        ?.manifest.tools.find((tool) => tool.name === toolName)?.timeLimit
    },

    async callTool(call, host, signal) {
      const ext = byTool.get(call.toolName)
      if (!ext?.callTool) {
        return {
          text: `Unknown Agent Tool: ${call.toolName}`,
          isError: true,
        }
      }
      return ext.callTool(call, host, signal)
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
