import assert from "node:assert/strict"

import type { AgentEvent, AgentRuntime } from "@workbench/agent-runtime"

import type { FakeModel } from "./fake-model.ts"

/** A line only the Named Agent's instructions have, so pi passed them on. */
const INSTRUCTIONS =
  "Review on two axes, Standards and Spec, and change nothing."

/**
 * A Named Agent reaches pi: its instructions are in what the model reads,
 * and its tools are only the built-ins of the Tool Kinds it names — here
 * reading and searching, so nothing that edits, writes or runs a command.
 * One model request, on one new Session.
 */
export async function agents(
  runtime: AgentRuntime,
  model: FakeModel,
  directory: string,
  untilSettled: (id: string) => { settled: Promise<AgentEvent[]> }
) {
  const session = await runtime.open(directory, {
    agent: {
      name: "reviewer",
      instructions: INSTRUCTIONS,
      tools: ["read", "search"],
    },
  })
  model.next({ text: "Reviewed." })
  const reviewed = untilSettled(session.id)
  await runtime.prompt(session.id, "Review the importer")
  await reviewed.settled
  const request = model.requests.at(-1)!
  assert.ok(
    JSON.stringify(request.messages).includes(INSTRUCTIONS),
    "the Agent's instructions didn't reach the model"
  )
  for (const tool of ["read", "grep", "find", "ls"])
    assert.ok(request.tools.includes(tool), `${tool} in ${request.tools}`)
  for (const tool of ["edit", "write", "bash"])
    assert.ok(!request.tools.includes(tool), `${tool} in ${request.tools}`)
}
