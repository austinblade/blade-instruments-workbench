import assert from "node:assert/strict"

import { writeFileSync } from "node:fs"
import { join } from "node:path"

import type { AgentEvent, AgentRuntime } from "@workbench/agent-runtime"

import type { FakeModel } from "./fake-model.ts"

/*
 * Compaction reaches pi (adr/0014). A Session told to compact at a small
 * budget compacts between the turns of a Run once a turn passes it, and
 * the same Run carries on to its end; Compact now on an idle Session
 * compacts as a person asked; and one told not to compact doesn't.
 */

type Settled = (id: string) => { settled: Promise<AgentEvent[]> }

const types = (events: AgentEvent[]) => events.map((e) => e.type)

export async function compacting(
  runtime: AgentRuntime,
  model: FakeModel,
  directory: string,
  untilSettled: Settled
) {
  const session = await runtime.open(directory)
  await runtime.compactAt(session.id, 4_000)
  // A first Run, under the budget, with something to summarise.
  writeFileSync(join(directory, "NOTES.md"), "tally counts lines. ".repeat(400))
  // pi adds an estimate of what came after its last request: the notes.
  model.next({ tool: "read", args: { path: "NOTES.md" }, promptTokens: 100 })
  model.next({ text: "Read the notes.", promptTokens: 2_200 })
  const first = untilSettled(session.id)
  await runtime.prompt(session.id, "Read the notes")
  assert.ok(!types(await first.settled).includes("compacting"))
  // The first turn reads 5,000 tokens: past the budget, before the next.
  model.next({ tool: "read", args: { path: "README.md" }, promptTokens: 5_000 })
  model.next({ text: "Read README.md: it is tally." })
  model.next({ text: "It is tally.", promptTokens: 300 })
  const ran = untilSettled(session.id)
  await runtime.prompt(session.id, "What is this project?")
  const events = await ran.settled
  const at = types(events).indexOf("compacted")
  assert.ok(at > -1, `it didn't compact: ${types(events)}`)
  assert.deepEqual(
    events.find((e) => e.type === "compacting"),
    { type: "compacting", reason: "budget" }
  )
  assert.equal(types(events).filter((t) => t === "run_started").length, 1)
  assert.ok(
    types(events.slice(at)).includes("message_text"),
    "the Run didn't carry on after compacting"
  )
  const compacted = events[at] as Extract<AgentEvent, { type: "compacted" }>
  assert.equal(compacted.failed, undefined)
  assert.ok((compacted.before ?? 0) > 4_000, JSON.stringify(compacted))

  // Compact now, idle, once there is more to summarise: as a person asked.
  model.next({ tool: "read", args: { path: "NOTES.md" }, promptTokens: 500 })
  model.next({ text: "Read them again.", promptTokens: 2_600 })
  const again = untilSettled(session.id)
  await runtime.prompt(session.id, "Read the notes again")
  await again.settled
  const asked: AgentEvent[] = []
  const done = new Promise<void>((resolve) => {
    const stop = runtime.events(session.id, (event) => {
      asked.push(event)
      if (event.type === "compacted") {
        stop()
        resolve()
      }
    })
  })
  model.next({ text: "The person asked what this project is: tally." })
  await runtime.compact(session.id)
  await done
  assert.deepEqual(asked.at(-1), {
    ...asked.at(-1),
    type: "compacted",
    reason: "asked",
  })

  // Told not to compact, it goes past its budget.
  const unbudgeted = await runtime.open(directory)
  await runtime.compactAt(unbudgeted.id, null)
  model.next({ tool: "read", args: { path: "README.md" }, promptTokens: 5_000 })
  model.next({ text: "It is tally.", promptTokens: 5_100 })
  const past = untilSettled(unbudgeted.id)
  await runtime.prompt(unbudgeted.id, "What is this project?")
  assert.ok(!types(await past.settled).includes("compacting"))
}
