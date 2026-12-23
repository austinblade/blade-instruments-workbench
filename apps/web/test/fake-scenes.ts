import type { Event } from "@workbench/host-api"

/** What a scene needs of the fake Host (fake-host.ts). */
type FakeHost = {
  openSession(path: string): string
  happen(sessionId: string, ...events: Event[]): void
  willReply(parts: string[], pause: "before"): void
  agent: { prompt(sessionId: string, text: string): void }
}

/*
 * Sessions a Scenario starts from, built on the fake Host (fake-host.ts)
 * as its Agent would leave them.
 */

let questions = 0

/** A Session whose Run a restart of the Host cut off (adr/0010). */
export function interruptedSession(host: FakeHost, path: string) {
  const id = host.openSession(path)
  host.happen(
    id,
    { type: "prompted", text: "Add a --json flag" },
    { type: "run_started" },
    { type: "run_settled", interrupted: true }
  )
  return id
}

/**
 * A Session whose Agent, working on a Prompt, asks `title`: to choose
 * one of `choices`.
 */
export function askingSession(
  host: FakeHost,
  path: string,
  title: string,
  choices: string[]
) {
  const id = host.openSession(path)
  host.willReply(["Done."], "before")
  host.agent.prompt(id, "Clean the build output")
  host.happen(id, {
    type: "question_asked",
    question: { id: `question-${++questions}`, title, kind: "choose", choices },
  })
  return id
}
