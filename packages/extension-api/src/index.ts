import type { ReactNode } from "react"

import type { BrowserAsk, BrowserReading, SessionId } from "@workbench/host-api"

/*
 * The Extension API (adr/0009): the one surface an Extension may import.
 * Message-only and serialisable, so an Extension can run in-process today
 * or out-of-process later without rewriting it.
 */

/** A Canvas View an Extension declares in its Manifest. */
export type ExtensionViewDeclaration = {
  readonly id: string
  readonly label: string
  /** What Desktop must lend for it to be offered (adr/0002). */
  readonly needs?: "browser"
}

/** An Agent Tool an Extension declares as data (JSON Schema parameters). */
export type AgentToolDefinition = {
  readonly name: string
  readonly label: string
  readonly description: string
  readonly parameters: Readonly<Record<string, unknown>>
  /**
   * How long a call may take, in milliseconds, not counting while it waits
   * on a Question. The Agent Runtime's own limit if absent: 15 seconds.
   */
  readonly timeLimit?: number
}

/**
 * A choice an Extension offers each Project, declared as data, which
 * Settings draws and the Host keeps. A `project-folder` is a folder inside
 * the Project, as a relative path; the Host refuses one outside it.
 */
export type ExtensionSettingDeclaration = {
  readonly key: string
  readonly label: string
  readonly description: string
  readonly kind: "project-folder"
  readonly default: string
}

/** What an Extension declares about itself as data (contexts/extensions). */
export type ExtensionManifest = {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly enabledByDefault: boolean
  readonly views: readonly ExtensionViewDeclaration[]
  readonly tools: readonly AgentToolDefinition[]
  readonly settings?: readonly ExtensionSettingDeclaration[]
}

/**
 * What every call into a Host Part carries: the Session and its Project,
 * the Session's Artifacts folder, a folder in the State Dir that is this
 * Extension's own across Sessions, and its Settings as the Project chose
 * them (each Manifest Setting's key, with its default if none was chosen).
 */
export type ExtensionCallContext = {
  readonly sessionId: SessionId
  readonly project: string
  readonly projectPath: string
  readonly artifactsDir: string
  readonly dataDir: string
  readonly settings: Readonly<Record<string, string>>
}

/** What the Host passes to an Extension's Host Part when its Agent Tool runs. */
export type AgentToolCall = ExtensionCallContext & {
  /** The Run the call is part of: the same for every call of one Run. */
  readonly runId: string
  readonly toolName: string
  readonly input: Readonly<Record<string, unknown>>
}

/** What an Agent Tool returns to the Agent Runtime. */
export type AgentToolResult = {
  readonly text: string
  /** Pictures for the Agent; only for a Session that `seesImages`. */
  readonly images?: readonly {
    readonly mimeType: string
    /** Base64. */
    readonly data: string
  }[]
  readonly details?: Readonly<Record<string, unknown>>
  readonly isError?: boolean
}

/** Context for a Web Part request handled by an Extension's Host Part. */
export type ExtensionRequestContext = ExtensionCallContext & {
  readonly clientId: string
}

/** A Question an Extension asks the person, with choices to answer it. */
export type ExtensionQuestion = {
  readonly title: string
  readonly detail?: string
  readonly choices: readonly string[]
}

/** What the Host does for an Extension's Host Part (message-only). */
export type ExtensionHostContext = {
  /** Ask Clients showing `sessionId` to open `viewId` in the Canvas. */
  openView(sessionId: SessionId, viewId: string, payload?: unknown): void
  /** Push a serialisable event to Clients for this Extension and Session. */
  emit(sessionId: SessionId, event: string, payload?: unknown): void
  /**
   * Ask the person a Question in `sessionId`, and wait. Undefined if they
   * dismiss it, its Run ends first, or `signal` aborts.
   */
  ask(
    sessionId: SessionId,
    question: ExtensionQuestion,
    signal?: AbortSignal
  ): Promise<string | undefined>
  /** Whether what a Session runs on sees images. */
  seesImages(sessionId: SessionId): Promise<boolean>
  /**
   * Ask Desktop's Browser to do something to a Session's Page (adr/0015),
   * and hear the Page as it is afterwards. Rejects with why it couldn't,
   * in words for the Agent: no Desktop is attached, for one.
   */
  browse(
    sessionId: SessionId,
    ask: BrowserAsk,
    signal?: AbortSignal
  ): Promise<BrowserReading>
}

/** The Host Part of an Extension (contexts/extensions/CONTEXT.md). */
export type ExtensionHostPart = {
  readonly manifest: ExtensionManifest
  /** `signal` aborts when the Run is stopped, or the call is out of time. */
  callTool?(
    call: AgentToolCall,
    host: ExtensionHostContext,
    signal: AbortSignal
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

/** Where a Session's Page is, as its View shows it. */
export type BrowserPageState = {
  readonly url: string
  readonly title: string
  readonly loading: boolean
  readonly canGoBack: boolean
  readonly canGoForward: boolean
  /** Why it couldn't be loaded, if it couldn't. */
  readonly error?: string
}

/** An element the person picked on a Page. */
export type PickedElement = {
  readonly url: string
  readonly selector: string
  readonly html: string
  /** Whether `html` was cut short. */
  readonly truncated: boolean
  readonly styles: Readonly<Record<string, string>>
  readonly size: { readonly width: number; readonly height: number }
  /** A PNG of it, base64, if it was on screen. */
  readonly picture?: string
}

/**
 * A Session's Page, which Desktop lends its View. Desktop draws it above
 * the whole Workbench, where the View says.
 */
export type ExtensionBrowserPage = {
  /** Draw it over this part of the window, in CSS pixels. */
  show(bounds: {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
  }): void
  /** Take it off screen. The Page stays as it is. */
  hide(): void
  open(url: string): void
  go(to: "back" | "forward" | "reload"): void
  /** Hear where it is, now and on every change; undefined with none open. */
  watch(listener: (state: BrowserPageState | undefined) => void): () => void
  /** Have the person pick an element; undefined if they don't. */
  pick(): Promise<PickedElement | undefined>
}

/** What the Workbench passes to an Extension's Web Part when rendering a View. */
export type ExtensionWebViewProps = {
  readonly sessionId: SessionId
  readonly project: string
  readonly client: ExtensionWebClient
  /**
   * Send `text` to the Session's Agent as the person's own Prompt: queued
   * behind a Run that is going, or starting one. Only for something the
   * person just did in the View.
   */
  readonly sendPrompt: (text: string) => Promise<void>
  /** Attach files to the Session's Composer, for the person to send. */
  readonly attach: (files: readonly File[]) => void
  /** Stop the Session's Run, as the person's own Stop. */
  readonly stopRun: () => Promise<void>
  /** The Session's Page, for a View that `needs` the Browser. */
  readonly page?: ExtensionBrowserPage
  /**
   * The document this Tab shows, for a Web Part with `documents`; undefined
   * in the View's own Tab, which is offered while none is open.
   */
  readonly document?: string
  /** Open another of the View's documents in a Tab of its own, or show it. */
  readonly openDocument: (path: string) => void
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

/**
 * How a Web Part gives each document its Views show a Tab of its own. The
 * Workbench names the Tab after the document's file, and remembers it.
 */
export type ExtensionDocuments = {
  /** The path of the document a request to open the View names, if any. */
  asked(payload: unknown): string | undefined
  /** Drawn on the document's Tab: a symbol for its type. */
  icon(path: string): ReactNode
  /** The person closes its Tab. False, and the Tab stays. */
  close(path: string, sessionId: SessionId): boolean
}

/** The Web Part of an Extension (contexts/extensions/CONTEXT.md). */
export type ExtensionWebPart = {
  readonly id: string
  /** Drawn on its Views' Tabs; a document's if absent. */
  readonly icon?: ReactNode
  readonly documents?: ExtensionDocuments
  renderView(viewId: string, props: ExtensionWebViewProps): ReactNode
}
