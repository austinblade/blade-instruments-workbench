import type {
  Event,
  ModelChoice,
  NewAttachment,
  SandboxSite,
  ToolKind,
} from "@workbench/host-api"

export type { ModelChoice }

/** What a Prompt carries for the Agent: an image, or a text file's text. */
export type PromptAttachment = NewAttachment

/*
 * The Agent Runtime port (adr/0003), shaped by what the sessions context
 * needs and written in the workbench's words: no runtime's own names cross
 * it. An Adapter implements it; the Contract Suite says what that means.
 */

/**
 * What an Agent does while it works a Prompt: the Events it causes. The
 * rest are a person's, and the Host records them.
 */
export type AgentEvent = Exclude<
  Event,
  {
    type:
      | "opened"
      | "prompted"
      | "prompt_waiting"
      | "prompt_removed"
      | "question_answered"
      | "model_chosen"
      | "compacts_automatically"
  }
>

/** A Session as the Agent Runtime keeps it. */
export type RuntimeSession = {
  readonly id: string
  /** The folder its Agent works in, as an absolute path. */
  readonly directory: string
}

/**
 * A Skill a Session's Agent can follow: its name, and its SKILL.md, as an
 * absolute path.
 */
export type RuntimeSkill = { readonly name: string; readonly path: string }

/** An Agent Tool offered to a Session's Agent by an Enabled Extension. */
export type RuntimeTool = {
  readonly name: string
  readonly label: string
  readonly description: string
  readonly parameters: Readonly<Record<string, unknown>>
  /**
   * The Host keeps this tool's time limit, so the Agent waits for as long
   * as its handler takes: a call may wait on a Question. Without it, the
   * Agent Runtime gives up on a call by its own limit.
   */
  readonly limitedByHost?: boolean
}

/** What a workbench-handled Agent Tool returns to the Agent Runtime. */
export type RuntimeToolResult = {
  readonly text: string
  /** Pictures for the Agent, for a Model that sees images. */
  readonly images?: readonly {
    readonly mimeType: string
    /** Base64. */
    readonly data: string
  }[]
  readonly details?: Readonly<Record<string, unknown>>
  readonly isError?: boolean
}

/**
 * Handles an Agent Tool call from a Session back into the Host. `signal`
 * aborts once nothing waits on the answer: its Run was stopped or ended.
 */
export type RuntimeToolHandler = (
  sessionId: string,
  name: string,
  input: Readonly<Record<string, unknown>>,
  signal: AbortSignal
) => Promise<RuntimeToolResult>

/** The Agent Tools and handler a Session receives when it opens. */
export type RuntimeSessionTools = {
  readonly tools: readonly RuntimeTool[]
  readonly call: RuntimeToolHandler
}

/** A Named Agent as the Agent Runtime needs it (contexts/projects, Named Agent). */
export type RuntimeAgent = {
  readonly name: string
  /** Its instructions, followed on top of the Agent Runtime's own. */
  readonly instructions: string
  /**
   * The only Tool Kinds its built-in tools may be; all when absent. Agent
   * Tools from Extensions are unaffected.
   */
  readonly tools?: readonly ToolKind[]
}

/** How a Session's Agent is set up when it opens, resumes, forks or clones. */
export type RuntimeOpening = {
  /**
   * What it runs on; the Agent Runtime's own choice when absent. Its
   * Thinking Level is one the Model supports.
   */
  readonly model?: ModelChoice
  /**
   * Exactly the Skills it is offered, and no others: none from the
   * person's home folder, nor from anywhere else it might look.
   */
  readonly skills?: readonly RuntimeSkill[]
  /** Agent Tools from Enabled Extensions, and their handler. */
  readonly tools?: RuntimeSessionTools
  /** The Named Agent it is, if not the Default Agent. */
  readonly agent?: RuntimeAgent
}

/**
 * What a Session's Agent keeps word for word when it compacts, as the Host
 * says (adr/0016): the Prompts, each clipped to 2k tokens and together at
 * most a quarter of its budget; how many Prompts between them it left to
 * the summaries; the summaries of its earlier Compactions, oldest first;
 * and the files it read and changed.
 */
export type RuntimeKept = {
  readonly prompts: readonly string[]
  readonly summarised: number
  readonly summaries: readonly string[]
  readonly read: readonly string[]
  readonly changed: readonly string[]
}

/** Where the Agent Runtime asks what a Session's Agent keeps. */
export type RuntimeKeep = (sessionId: string) => Promise<RuntimeKept>

/** Which optional operations this Agent Runtime supports. */
export type Capabilities = {
  /** Steering a Run: `steer` and `takeBackSteers`. */
  readonly steer: boolean
}

export type Unsubscribe = () => void

// ---- Models (contexts/sessions/CONTEXT.md) ----------------------------------

/** How hard a Model thinks before it answers, least first. */
export type ThinkingLevel = ModelChoice["thinking"]

/** A Model an Agent can run on now: its provider has an Account. */
export type RuntimeModel = {
  readonly providerId: string
  /** Its id within its provider. */
  readonly id: string
  readonly name: string
  /** The Thinking Levels it supports, least first; just "off" if none. */
  readonly thinking: readonly ThinkingLevel[]
  /** Whether it sees an image a Prompt carries. */
  readonly images: boolean
  /** How many tokens of context it holds, if known. */
  readonly window?: number
}

// ---- Accounts (contexts/accounts/CONTEXT.md) --------------------------------

/** How a Sign-in proves who the person is. */
export type SignInMethod = "api_key" | "browser" | "device_code"

/** A Model Provider as the Agent Runtime knows it. Never a Credential. */
export type RuntimeModelProvider = {
  readonly id: string
  readonly name: string
  /** The Methods it can be signed in by, the most usual first. */
  readonly methods: readonly SignInMethod[]
  /** Offered before the rest. */
  readonly popular: boolean
  /** The Method its Account was signed in by, or null with no Account. */
  readonly signedIn: SignInMethod | null
  /** The app it needs that isn't installed on the Host, by name. */
  readonly missingApp?: string
  /** What it calls the key it takes, if not an API key: Claude Code's is a token. */
  readonly keyName?: string
}

/**
 * What a Sign-in starts with. An API key travels in with it, and nothing
 * the Agent Runtime says afterwards carries it back.
 */
export type SignInRequest =
  | { readonly method: "api_key"; readonly key: string }
  | { readonly method: "browser" | "device_code" }

/** What a Sign-in asks of, or tells, the person on the way. */
export type SignInStep =
  /** Sign in on this page; if `pasteCode`, it may give a code to paste back. */
  | {
      readonly kind: "open_page"
      readonly url: string
      readonly pasteCode: boolean
    }
  /** Enter `code` at `url`, on the site the person knows as `site`. */
  | {
      readonly kind: "enter_code"
      readonly code: string
      readonly url: string
      readonly site: string
    }
  | { readonly kind: "progress"; readonly text: string }

/** A Sign-in under way. */
export type SignInAttempt = {
  /** A code the person pasted back from the provider's page. */
  answer(code: string): void
  /** Give up. `finished` settles "cancelled". */
  cancel(): void
  /** Signed in or cancelled; rejects with why, if it failed. */
  readonly finished: Promise<"signed_in" | "cancelled">
}

export interface AgentRuntime {
  readonly capabilities: Capabilities
  /**
   * Open a Session whose Agent works in `directory`, set up as `opening`
   * says. It resolves with what the Agent runs on, if anything can be.
   */
  open(
    directory: string,
    opening?: RuntimeOpening
  ): Promise<RuntimeSession & { model: ModelChoice | null }>
  /**
   * Reopen a Session this Agent Runtime opened before, perhaps before a
   * restart, with its Agent's memory of it (adr/0010), set up as `opening`
   * says. A Session it has open comes back as it is, with the Skills it
   * has. Rejects if it can't.
   */
  resume(
    sessionId: string,
    directory: string,
    opening?: RuntimeOpening
  ): Promise<RuntimeSession & { model: ModelChoice | null }>
  /**
   * Fork a Session before its `promptIndex`-th Prompt (0-based) into a new
   * Session in `directory`, carrying only the Agent's memory before that
   * Prompt and leaving `sessionId` untouched.
   */
  fork(
    sessionId: string,
    directory: string,
    promptIndex: number,
    opening?: RuntimeOpening
  ): Promise<RuntimeSession & { model: ModelChoice | null }>
  /**
   * Clone a Session at its current end into a new Session in `directory`,
   * carrying the Agent's full memory so far and leaving `sessionId` untouched.
   */
  clone(
    sessionId: string,
    directory: string,
    opening?: RuntimeOpening
  ): Promise<RuntimeSession & { model: ModelChoice | null }>
  /**
   * Ask a Session's Agent something. Resolves once the Agent has taken it
   * up, not when it settles: what it does arrives as Events.
   *
   * Text that starts with `/name`, followed by a space or the end, where
   * `name` is one of the Session's Skills, asks the Agent to follow that
   * Skill with the rest of the text (`skillNamed`). Any other text, such as
   * `/usr/bin has no git`, goes as written.
   */
  prompt(
    sessionId: string,
    text: string,
    attachments?: readonly PromptAttachment[]
  ): Promise<void>
  /**
   * Steer a Session's Run: the Agent reads `text` after its current tool
   * call, says so with a `steered` Event, and goes on within the Run.
   * Refused if no Run is going, or if `capabilities.steer` is false. A
   * steer can name a Skill as a Prompt can.
   */
  steer(
    sessionId: string,
    text: string,
    attachments?: readonly PromptAttachment[]
  ): Promise<void>
  /** Take back every steer the Agent hasn't read yet, in the order sent. */
  takeBackSteers(sessionId: string): Promise<string[]>
  /**
   * Stop a Session's Run, if one is going. It settles, and no steer it
   * hadn't read is read.
   */
  stop(sessionId: string): Promise<void>
  /**
   * Answer the Question a Session's Agent asked with a `question_asked`
   * Event; with no `answer`, the Agent goes on without one. An Agent gives
   * up on its own once a Question's time limit runs out, and ignores an
   * answer to a Question it no longer waits on.
   */
  answer(sessionId: string, questionId: string, answer?: string): Promise<void>
  /**
   * End a Session's Agent and forget the Session, with what the Agent
   * remembers of it: it isn't kept, and can't be resumed with that memory.
   * Its Run, if one is going, ends without settling.
   */
  forget(sessionId: string): Promise<void>
  /**
   * Guess the person's next Prompt in a Session whose Run settled: a short
   * line in their words (a Suggested Prompt), or null when there is none
   * to guess, or it can't. The guess never enters the Agent's memory, nor
   * holds up a Prompt sent meanwhile.
   */
  suggest(sessionId: string): Promise<string | null>
  /**
   * Title a Session whose Run settled: a few words for what it is about, or
   * null when there is no saying yet, or it can't. As with a guess, the
   * asking never enters the Agent's memory, nor holds up a Prompt.
   */
  title(sessionId: string): Promise<string | null>
  /** Follow a Session's Events from now on. */
  events(sessionId: string, listener: (event: AgentEvent) => void): Unsubscribe
  /**
   * Run a Session on `model` from its Agent's next model request, without
   * restarting a Run. Resolves with what it runs on: the Thinking Level
   * the Model supports nearest the one asked for.
   */
  choose(sessionId: string, model: ModelChoice): Promise<ModelChoice>
  /**
   * Where a Session's Agent compacts its context (adr/0016): once a turn
   * takes it past `tokens`, before its next model request, saying so with
   * `compacting` and `compacted` Events, and its Run carries on. A request
   * its Model refused for too long a context, it compacts and retries.
   * With null it doesn't compact automatically at all, and such a request
   * fails. Its Usage reports `tokens` as its budget.
   */
  compactAt(sessionId: string, tokens: number | null): Promise<void>
  /**
   * Compact a Session's context now, as a person asked: at once if its
   * Agent is idle, or once its current turn ends, and its Run carries on;
   * if the Run ends first, once it settles (adr/0016). `instructions`
   * say what its summary should keep.
   */
  compact(sessionId: string, instructions?: string): Promise<void>
  /**
   * Ask `keep`, as a Session's Agent compacts, what it keeps word for
   * word. Each Compaction keeps that, and a summary of only the span it
   * removes, which its `compacted` Event carries. Until a Host says, it
   * keeps every Prompt it read.
   */
  keepWith(keep: RuntimeKeep): void
  /** Every Model a signed-in Account offers, each provider's in its order. */
  models(): Promise<RuntimeModel[]>
  /** Every Session this Agent Runtime keeps. */
  list(): Promise<RuntimeSession[]>

  /** Every Model Provider it can sign in to, and which it is signed in to. */
  providers(): Promise<RuntimeModelProvider[]>
  /**
   * Sign in to a Model Provider. Its steps arrive at `step`. Once it is
   * signed in, a waiting Session's Agent can use the provider at once, and
   * a working one when its Run settles, without an Event; it reaches the
   * provider's Sites from its next Prompt (`reaches`).
   */
  signIn(
    providerId: string,
    request: SignInRequest,
    step: (step: SignInStep) => void
  ): SignInAttempt
  /** Sign out of a Model Provider. It reaches Sessions as a Sign-in does. */
  signOut(providerId: string): Promise<void>
  /** The Model Providers a Session's Agent can use now, by id. */
  usableBy(sessionId: string): Promise<string[]>
  /**
   * The Sites a Session's Agent was last started to reach (adr/0017): its
   * signed-in providers' and its local model's, which its Process Start
   * names. After a Sign-in or Sign-out, its Agent starts again before its
   * next Prompt to reach what it then can, never during a Run. None for a
   * Session it hasn't opened.
   */
  reaches(sessionId: string): SandboxSite[]
}
