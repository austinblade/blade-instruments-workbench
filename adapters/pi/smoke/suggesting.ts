import assert from "node:assert/strict"

import type { AgentEvent, AgentRuntime } from "@workbench/agent-runtime"

import type { FakeModel } from "./fake-model.ts"
import { bounded, until } from "./waiting.ts"

/**
 * A guess at my next Prompt, in a Session whose Run settled: the session's
 * model asked beside the conversation, never in the Agent's memory; a
 * Prompt sent meanwhile aborts the guess. Then a Title, asked the same way.
 */
export async function suggesting(
  runtime: AgentRuntime,
  model: FakeModel,
  sessionId: string,
  untilSettled: (id: string) => {
    events: AgentEvent[]
    settled: Promise<AgentEvent[]>
  }
) {
  model.next({ text: '"commit this"\nbecause it is done' })
  const guessAt = model.requests.length
  assert.equal(await runtime.suggest(sessionId), "commit this")
  const guessed = JSON.stringify(model.requests[guessAt]?.messages)
  assert.ok(guessed.includes("What did I ask for?"), guessed)
  assert.ok(guessed.includes("[NEXT MESSAGE]"), guessed)

  model.next({ stall: true })
  const late = runtime.suggest(sessionId)
  await until(() => model.requests.length > guessAt + 1)
  model.next({ text: "Committed." })
  const committed = untilSettled(sessionId)
  await runtime.prompt(sessionId, "commit this")
  const said = (await committed.settled).flatMap((event) =>
    event.type === "message_text" ? [event.text] : []
  )
  assert.equal(said.join(""), "Committed.")
  assert.equal(await bounded(late), null)
  const next = JSON.stringify(model.requests.at(-1)?.messages)
  assert.ok(next.includes("commit this"), next)
  assert.ok(!next.includes("[NEXT MESSAGE]"), next)

  model.next({ text: '"Export as JSON."' })
  const titleAt = model.requests.length
  assert.equal(await runtime.title(sessionId), "Export as JSON")
  const titled = JSON.stringify(model.requests[titleAt]?.messages)
  assert.ok(titled.includes("[SESSION TITLE]"), titled)
  assert.ok(!titled.includes("[NEXT MESSAGE]"), titled)
}
