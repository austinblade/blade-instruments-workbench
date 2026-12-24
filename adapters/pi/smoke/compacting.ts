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
 *
 * Each Compaction keeps what the Host says word for word, and asks the
 * Model to summarise only the span it removes (Keep the person's words).
 * Compact now during a Run compacts at the end of the turn, and the Run
 * carries on. What a person said to keep (/compact's instructions) reaches
 * the summariser, idle or between turns.
 */

/** Whether a request asked the Model to summarise, keeping `focus`. */
const summarisedKeeping = (
  requests: { messages: unknown[] }[],
  focus: string
) =>
  requests.some((r) =>
    sent(r).includes(`The person asked that the summary keep this: ${focus}`)
  )

/** What the Host would keep: these Prompts, and the files. */
const KEPT = {
  prompts: ["Read the notes", "What is this project?"],
  summarised: 0,
  summaries: [],
  read: ["NOTES.md"],
  changed: [],
}

/** Everything a model request sent, as text. */
const sent = (request: { messages: unknown[] }) =>
  JSON.stringify(request.messages)

type Settled = (id: string) => { settled: Promise<AgentEvent[]> }

const types = (events: AgentEvent[]) => events.map((e) => e.type)

export async function compacting(
  runtime: AgentRuntime,
  model: FakeModel,
  directory: string,
  untilSettled: Settled
) {
  const keeping: string[] = []
  runtime.keepWith(async (id) => {
    keeping.push(id)
    return KEPT
  })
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
  // It asked the Host what to keep, and summarised the span with our
  // headings; the Event carries only that summary.
  assert.deepEqual(keeping, [session.id])
  assert.equal(compacted.summary, "Read README.md: it is tally.")
  const summarising = model.requests.find((r) =>
    sent(r).includes("Failed approaches")
  )
  assert.ok(summarising, "the Model wasn't asked for our summary")
  const after = sent(model.requests.at(-1)!)
  assert.ok(
    after.includes("<prompt>\\nRead the notes\\n</prompt>") &&
      after.includes("Read README.md: it is tally.") &&
      after.includes("- NOTES.md"),
    `the context after didn't keep the person's words: ${after.slice(0, 600)}`
  )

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
  await runtime.compact(session.id, "what tally is")
  await done
  assert.ok(
    summarisedKeeping(model.requests, "what tally is"),
    "the summary wasn't asked to keep what the person said, idle"
  )
  assert.deepEqual(asked.at(-1), {
    ...asked.at(-1),
    type: "compacted",
    reason: "asked",
  })

  // Compact now while a tool runs: it compacts once the turn ends, and the
  // same Run carries on.
  await runtime.compactAt(session.id, 1_000_000)
  model.next({ tool: "bash", args: { command: "sleep 2" }, promptTokens: 900 })
  model.next({ text: "The notes say tally counts lines." })
  model.next({ text: "Carried on.", promptTokens: 400 })
  const during = untilSettled(session.id)
  const running = new Promise<void>((resolve) => {
    const stop = runtime.events(session.id, (event) => {
      if (event.type !== "tool_call_started") return
      stop()
      resolve()
    })
  })
  await runtime.prompt(session.id, "Run a slow command")
  await running
  await runtime.compact(session.id, "the slow command")
  const midRun = await during.settled
  assert.ok(
    summarisedKeeping(model.requests, "the slow command"),
    "the summary wasn't asked to keep what the person said, mid-Run"
  )
  const between = types(midRun).indexOf("compacted")
  assert.ok(between > -1, `it didn't compact mid-Run: ${types(midRun)}`)
  assert.deepEqual(midRun[between], {
    type: "compacted",
    reason: "asked",
    before: (midRun[between] as { before: number }).before,
    after: (midRun[between] as { after: number }).after,
    summary: "The notes say tally counts lines.",
  })
  assert.equal(types(midRun).filter((t) => t === "run_started").length, 1)
  assert.ok(
    types(midRun.slice(between)).includes("message_text"),
    "the Run didn't carry on after compacting mid-Run"
  )
  assert.ok(
    sent(model.requests.at(-1)!).includes("The notes say tally counts lines."),
    "the next request didn't carry the summary"
  )

  // Told not to compact, it goes past its budget.
  const unbudgeted = await runtime.open(directory)
  await runtime.compactAt(unbudgeted.id, null)
  model.next({ tool: "read", args: { path: "README.md" }, promptTokens: 5_000 })
  model.next({ text: "It is tally.", promptTokens: 5_100 })
  const past = untilSettled(unbudgeted.id)
  await runtime.prompt(unbudgeted.id, "What is this project?")
  assert.ok(!types(await past.settled).includes("compacting"))
}
