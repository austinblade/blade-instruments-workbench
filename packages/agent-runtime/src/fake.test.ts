import { expect, test } from "vitest"

import { agentRuntimeContract } from "./contract.ts"
import { FakeRuntime } from "./fake.ts"
import type { AgentEvent } from "./port.ts"

agentRuntimeContract("the Fake Runtime", async () => {
  const runtime = new FakeRuntime()
  return {
    runtime,
    directory: "/home/person/dev/tally",
    willReply: (text) => runtime.willReply([text]),
    willKeepWorking: () => runtime.willReply(["Done."], { pause: "before" }),
  }
})

async function run(runtime: FakeRuntime, prompt = "Add a --json flag") {
  const { id } = await runtime.open("/home/person/dev/tally")
  const events: AgentEvent[] = []
  runtime.events(id, (event) => events.push(event))
  await runtime.prompt(id, prompt)
  return events
}

const settled = (events: AgentEvent[]) =>
  events.some((event) => event.type === "run_settled")

test("an Agent told to wait for me works until I let it reply", async () => {
  const runtime = new FakeRuntime()
  runtime.willReply(["Done."], { pause: "before" })
  const events = await run(runtime)
  await expect.poll(() => runtime.waiting).toBe(true)
  expect(settled(events)).toBe(false)
  runtime.letReply()
  await expect.poll(() => settled(events)).toBe(true)
})

test("an Agent that replies in parts waits for me between them", async () => {
  const runtime = new FakeRuntime()
  runtime.willReply(["I'll add the flag.", "Done."], { pause: "between" })
  const events = await run(runtime)
  await expect.poll(() => runtime.waiting).toBe(true)
  expect(JSON.stringify(events)).toContain("flag.")
  expect(JSON.stringify(events)).not.toContain("Done.")
  runtime.letReply()
  await expect.poll(() => settled(events)).toBe(true)
})

test("with nothing scripted, the Agent gives its default reply", async () => {
  const runtime = new FakeRuntime({ reply: (prompt) => [`You said ${prompt}`] })
  const events = await run(runtime, "hello")
  await expect.poll(() => settled(events)).toBe(true)
  expect(
    events.map((e) => (e.type === "message_text" ? e.text : "")).join("")
  ).toBe("You said hello")
})

test("a Tool Call starts and ends inside the Run", async () => {
  const runtime = new FakeRuntime()
  runtime.willReply([{ tool: "read", target: "README.md", output: "# tally" }])
  const events = await run(runtime)
  await expect.poll(() => settled(events)).toBe(true)
  expect(events.map((e) => e.type)).toEqual([
    "run_started",
    "tool_call_started",
    "tool_call_ended",
    "run_settled",
  ])
})
