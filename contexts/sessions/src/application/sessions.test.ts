import { FakeRuntime } from "@workbench/agent-runtime/fake"
import type { LoggedEvent } from "@workbench/host-api"
import { expect, test } from "vitest"

import { NotWaiting } from "./errors.ts"
import { createSessions } from "./sessions.ts"

/** A clock where no time passes: no Question's time limit runs out. */
const clock = { now: () => 0, after: () => () => {} }

const setup = () => {
  const agents = new FakeRuntime()
  return { agents, sessions: createSessions({ agents, clock, epoch: "e1" }) }
}

test("a Session is named by its first Prompt, not its later ones", async () => {
  const { sessions } = setup()
  const { id } = await sessions.open("/home/person/dev/tally")
  await sessions.prompt(id, "Add a --json flag")
  await expect.poll(() => sessions.list()[0]?.status).toBe("idle")
  await sessions.prompt(id, "And a --csv flag")
  expect(sessions.list()[0]?.name).toBe("Add a --json flag")
})

test("a Session was last active when it was opened or last prompted", async () => {
  let now = 1000
  const agents = new FakeRuntime()
  const ticking = { now: () => now, after: () => () => {} }
  const sessions = createSessions({ agents, clock: ticking, epoch: "e1" })
  const { id } = await sessions.open("/home/person/dev/tally")
  expect(sessions.list()[0]?.activeAt).toBe(1000)
  now = 5000
  await sessions.prompt(id, "Add a --json flag")
  expect(sessions.list()[0]?.activeAt).toBe(5000)
})

test("a Prompt while the Agent is working steers it, within the Run", async () => {
  const { agents, sessions } = setup()
  agents.willReply(["Done."], { pause: "before" })
  const { id } = await sessions.open("/home/person/dev/tally")
  await sessions.prompt(id, "Add a --json flag")
  await sessions.prompt(id, "Hurry up")
  agents.letReply()
  await expect.poll(() => sessions.list()[0]?.status).toBe("idle")
  expect(agents.received.map((r) => [r.as, r.text])).toEqual([
    ["prompt", "Add a --json flag"],
    ["steer", "Hurry up"],
  ])
})

test("a removed steer is taken back, and the rest are sent again in order", async () => {
  const { agents, sessions } = setup()
  agents.willReply(["Done."], { pause: "before" })
  const { id } = await sessions.open("/home/person/dev/tally")
  await sessions.prompt(id, "Add a --json flag")
  for (const text of ["First", "Second", "Third"])
    await sessions.prompt(id, text)
  const attachment = sessions.attach(id, undefined, () => {})
  if (attachment.catchUp.kind !== "fresh") throw new Error("expected fresh")
  const second = attachment.catchUp.conversation.waiting[1]!
  await sessions.removePrompt(id, second.id)
  agents.letReply()
  await expect.poll(() => sessions.list()[0]?.status).toBe("idle")
  expect(agents.received.map((r) => r.text)).toEqual([
    "Add a --json flag",
    "First",
    "Third",
  ])
})

test("a Prompt the Agent already has can't be removed", async () => {
  const { sessions } = setup()
  const { id } = await sessions.open("/home/person/dev/tally")
  await expect(sessions.removePrompt(id, "nope")).rejects.toThrow(NotWaiting)
})

test("a follower hears every Event after its catch-up, and none after it detaches", async () => {
  const { agents, sessions } = setup()
  agents.willReply(["Done."], { pause: "before" })
  const { id } = await sessions.open("/home/person/dev/tally")
  const heard: LoggedEvent[] = []
  const attachment = sessions.attach(id, undefined, (e) => heard.push(e))
  await sessions.prompt(id, "Add a --json flag")
  expect(heard.map((e) => e.event.type)).toEqual(["prompted", "run_started"])
  attachment.detach()
  agents.letReply()
  await expect.poll(() => sessions.list()[0]?.status).toBe("idle")
  expect(heard).toHaveLength(2)
})

test("the Rail's list is told when a Session opens and when its Status changes", async () => {
  const { sessions } = setup()
  const told: string[] = []
  sessions.watch((list) => told.push(list.map((s) => s.status).join()))
  const { id } = await sessions.open("/home/person/dev/tally")
  await sessions.prompt(id, "Add a --json flag")
  await expect.poll(() => told.at(-1)).toBe("idle")
  expect(told).toContain("working")
})

test("a Default Model nobody offers any more opens on the Agent Runtime's own", async () => {
  const agents = new FakeRuntime({ signedIn: ["openai"] })
  const sessions = createSessions({
    agents,
    clock,
    epoch: "e1",
    defaults: {
      read: () => ({
        providerId: "anthropic",
        modelId: "claude-opus",
        thinking: "high",
      }),
      save: () => {},
    },
  })
  const { id } = await sessions.open("/home/person/dev/tally")
  const attachment = sessions.attach(id, undefined, () => {})
  expect(attachment.catchUp).toMatchObject({
    conversation: { model: { providerId: "openai", thinking: "medium" } },
  })
})
