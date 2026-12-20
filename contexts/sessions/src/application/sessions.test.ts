import { FakeRuntime } from "@workbench/agent-runtime/fake"
import type { LoggedEvent } from "@workbench/host-api"
import { expect, test } from "vitest"

import { AgentIsWorking, createSessions } from "./sessions.ts"

const setup = () => {
  const agents = new FakeRuntime()
  return { agents, sessions: createSessions({ agents, epoch: "e1" }) }
}

test("a Session is named by its first Prompt, not its later ones", async () => {
  const { sessions } = setup()
  const { id } = await sessions.open("/home/person/dev/tally")
  await sessions.prompt(id, "Add a --json flag")
  await expect.poll(() => sessions.list()[0]?.status).toBe("idle")
  await sessions.prompt(id, "And a --csv flag")
  expect(sessions.list()[0]?.name).toBe("Add a --json flag")
})

test("a Prompt while the Agent is working is refused", async () => {
  const { agents, sessions } = setup()
  agents.willReply(["Done."], { pause: "before" })
  const { id } = await sessions.open("/home/person/dev/tally")
  await sessions.prompt(id, "Add a --json flag")
  await expect(sessions.prompt(id, "Hurry up")).rejects.toThrow(AgentIsWorking)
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
