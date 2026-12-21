import type { ModelChoice, Question } from "@workbench/host-api"

/*
 * How a test scripts the Fake Runtime's Agent (fake.ts), and what it
 * records of what the Agent did and was told.
 *
 *   fake.willReply(["I'll add the flag.", "Done."])        replies at once
 *   fake.willReply(["Done."], { pause: "before" })          when I let it
 *   fake.letReply()                                         and now I do
 *   fake.letReply(["Steered."])                             with this instead
 *   fake.willReply([{ think: "The rows…" }, "Done."])       thinks first
 *
 * A steer waits until the Agent's next step: before the next part of its
 * reply, or before it settles.
 *
 *   fake.willReply([{ ask: { title: "Run it?", kind: "yes_no" } }, "Ran."])
 *
 * asks a Question and waits for its answer, or for its time limit, before
 * the rest; `then` makes the rest from the answer.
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
  | { tool: string; target: string; output?: string; failed?: boolean }
  | { ask: Ask; then?: (answer: string | undefined) => ReplyPart[] }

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
  /** What is left of its reply. */
  rest: ReplyPart[]
  /** Steers it hasn't read yet. */
  steers: string[]
  /** The Question it waits on, and how to give it its answer. */
  asking?: { id: string; answer(answer: string | undefined): void }
}

/** What a Session's Agent read: a Prompt that started a Run, or a steer. */
export type Received = {
  sessionId: string
  text: string
  as: "prompt" | "steer"
}

/** What the Agent was told when it asked `title`; `undefined` for nothing. */
export type Answered = {
  sessionId: string
  title: string
  answer: string | undefined
}

/** A model request a Session's Agent made, and what it ran on. */
export type ModelRequest = { sessionId: string; model: ModelChoice | null }
