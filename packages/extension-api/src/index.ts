import type { ReactNode } from "react"

import type { SessionId } from "@workbench/host-api"

/*
 * The Extension API (adr/0009): the one surface an Extension may import.
 * Message-only and serialisable, so an Extension can run in-process today
 * or out-of-process later without rewriting it.
 */

/** A Canvas View an Extension declares in its Manifest. */
export type ExtensionViewDeclaration = {
  readonly id: string
  readonly label: string
}

/** An Agent Tool an Extension declares as data (JSON Schema parameters). */
export type AgentToolDefinition = {
  readonly name: string
  readonly label: string
  readonly description: string
  readonly parameters: Readonly<Record<string, unknown>>
}

/** What an Extension declares about itself as data (contexts/extensions). */
export type ExtensionManifest = {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly enabledByDefault: boolean
  readonly views: readonly ExtensionViewDeclaration[]
  readonly tools: readonly AgentToolDefinition[]
}

/** What the Host passes to an Extension's Host Part when its Agent Tool runs. */
export type AgentToolCall = {
  readonly sessionId: SessionId
  readonly project: string
  readonly projectPath: string
  readonly artifactsDir: string
  readonly toolName: string
  readonly input: Readonly<Record<string, unknown>>
}

/** What an Agent Tool returns to the Agent Runtime. */
export type AgentToolResult = {
  readonly text: string
  readonly details?: Readonly<Record<string, unknown>>
  readonly isError?: boolean
}

/** Context for a Web Part request handled by an Extension's Host Part. */
export type ExtensionRequestContext = {
  readonly clientId: string
  readonly sessionId: SessionId
  readonly project: string
  readonly projectPath: string
  readonly artifactsDir: string
}

/** How an Extension's Host Part notifies Clients (message-only). */
export type ExtensionHostContext = {
  /** Ask Clients showing `sessionId` to open `viewId` in the Canvas. */
  openView(sessionId: SessionId, viewId: string, payload?: unknown): void
  /** Push a serialisable event to Clients for this Extension and Session. */
  emit(sessionId: SessionId, event: string, payload?: unknown): void
}

/** The Host Part of an Extension (contexts/extensions/CONTEXT.md). */
export type ExtensionHostPart = {
  readonly manifest: ExtensionManifest
  callTool?(
    call: AgentToolCall,
    host: ExtensionHostContext
  ): Promise<AgentToolResult>
  handleRequest?(
    action: string,
    payload: unknown,
    ctx: ExtensionRequestContext,
    host: ExtensionHostContext
  ): Promise<unknown>
  closeSession?(sessionId: SessionId): void
  closeClient?(clientId: string): void
  close?(): void
}

/** How an Extension's Web Part talks to its Host Part over the Host API. */
export type ExtensionWebClient = {
  request<T = unknown>(action: string, payload?: unknown): Promise<T>
  subscribe(listener: (event: string, payload: unknown) => void): () => void
  onReconnect(reload: () => void): () => void
}

/** What the Workbench passes to an Extension's Web Part when rendering a View. */
export type ExtensionWebViewProps = {
  readonly sessionId: SessionId
  readonly project: string
  readonly client: ExtensionWebClient
  readonly opens: readonly {
    readonly seq: number
    readonly payload?: unknown
  }[]
  /** Render markdown using the Workbench's own renderer. `prose` sets it
   * as Prose (Workbench language): document-sized, as the Viewer's Preview
   * shows a file, rather than at a Transcript's message size. */
  readonly renderMarkdown: (
    source: string,
    options?: {
      readonly prose?: boolean
      readonly onNavigate?: (href: string) => boolean
    }
  ) => ReactNode
}

/** The Web Part of an Extension (contexts/extensions/CONTEXT.md). */
export type ExtensionWebPart = {
  readonly id: string
  renderView(viewId: string, props: ExtensionWebViewProps): ReactNode
}
