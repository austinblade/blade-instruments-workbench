import type { ModelChoice, Question } from "@workbench/host-api"

/*
 * How a test scripts the Fake Runtime's Agent (fake.ts), and what it
 * records of what the Agent did and was told.
 */

/** A Question the Agent asks: the Runtime gives it its id. */
export type Ask = Omit<Question, "id" | "answersBy">

/** One piece of a reply: a Message's text, a Tool Call or a Question. */
export type ReplyPart =
  | string
  | { tool: string; target: string; output?: string; failed?: boolean }
  | { ask: Ask; then?: (answer: string | undefined) => ReplyPart[] }

/**
 * Where the Agent waits for `letReply()`: before it writes anything, between
 * each part of its reply, or nowhere.
 */
export type Pause = "none" | "before" | "between"

export type Script = { parts: ReplyPart[]; pause: Pause }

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
