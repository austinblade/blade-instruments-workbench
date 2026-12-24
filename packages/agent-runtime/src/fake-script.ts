import type {
  FileChange,
  ModelChoice,
  NewAttachment as PromptAttachment,
  Question,
  ToolKind,
} from "@workbench/host-api"

/*
 * How a test scripts the Fake Runtime's Agent (fake.ts), and what it
 * records of what the Agent did and was told.
 *
 *   fake.willReply(["I'll add the flag.", "Done."])        replies at once
 *   fake.willReply(["Done."], { pause: "before" })          when I let it
 *   fake.letReply()                                         and now I do
 *   fake.letReply(["Steered."])                             with this instead
 *   fake.willReply([{ think: "The rows…" }, "Done."])       thinks first
 *   fake.willReply([{ tool: "bash", target: "pnpm test" }])  uses a tool
 *
 * A Tool Call `prints` its output line by line as it runs; it `holds`
 * there, still running, printing each line `print()` gives it, until
 * `letReply()`.
 *
 * A steer waits until the Agent's next step: before the next part of its
 * reply, or before it settles.
 *
 *   fake.willReply([{ ask: { title: "Run it?", kind: "yes_no" } }, "Ran."])
 *
 * asks a Question and waits for its answer, or for its time limit, before
 * the rest; `then` makes the rest from the answer.
 *
 *   fake.willReply([{ context: 401_000 }, "Done."])   a turn fills the context
 *   fake.willReply([{ tooLong: true }, "Done."])      a request is refused
 *
 * and the Agent compacts as fake-compaction.ts says.
 */

/** A Question the Agent asks: the Runtime gives it its id. */
export type Ask = Omit<Question, "id" | "answersBy">

/**
 * One piece of a reply: a Message's text, what the Agent thinks, a Tool
 * Call or a Question.
 */
export type ReplyPart =
  | string
  | { think: string }
  | Tool
  | { ask: Ask; then?: (answer: string | undefined) => ReplyPart[] }
  | Context
  | { tooLong: true }

/**
 * A turn after which the context holds `context` tokens, and what its
 * request read from and wrote to the cache.
 */
export type Context = {
  context: number
  cacheRead?: number
  cacheWrite?: number
}

/** A Tool Call the Agent makes, and how it ends. */
export type Tool = {
  tool: string
  kind?: ToolKind
  target: string
  /** What it prints as it runs: each a line more of its output. */
  prints?: string[]
  /** Whether it holds, still running, until `letReply()`; it `print`s meanwhile. */
  holds?: boolean
  /** Its output at the end: what it printed, if not given. */
  output?: string
  failed?: boolean
  exitCode?: number
  change?: FileChange
  /** How long it took, in ms, as the Runtime measured it. */
  took?: number
}

/**
 * Where the Agent waits for `letReply()`: before it writes anything, between
 * each part of its reply, or nowhere.
 */
export type Pause = "none" | "before" | "between"

export type Script = { parts: ReplyPart[]; pause: Pause }

/** A Session's Run of its Script, as it goes. */
export type Run = {
  stopped: boolean
  release?: () => void
  /** The tool it holds in prints `line`. */
  print?: (line: string) => void
  /** What is left of its reply. */
  rest: ReplyPart[]
  /** Steers it hasn't read yet. */
  steers: { text: string; attachments: readonly PromptAttachment[] }[]
  /** The Question it waits on, and how to give it its answer. */
  asking?: { id: string; answer(answer: string | undefined): void }
}

/** What a Session's Agent read: a Prompt that started a Run, or a steer. */
export type Received = {
  sessionId: string
  text: string
  /** What it carried, if anything. */
  attachments: readonly PromptAttachment[]
  as: "prompt" | "steer"
  /** The Skill it asked the Agent to follow, if it named one; `text` is
   * still all the person wrote. */
  skill?: string
}

/** What the Agent was told when it asked `title`; `undefined` for nothing. */
export type Answered = {
  sessionId: string
  title: string
  answer: string | undefined
}

/** A model request a Session's Agent made, and what it ran on. */
export type ModelRequest = { sessionId: string; model: ModelChoice | null }
