import { FakeRuntime } from "@workbench/agent-runtime/fake"
import type { NewAttachment } from "@workbench/host-api"
import { expect, test } from "vitest"

import { EmptyPrompt, TooLarge } from "./errors.ts"
import { memoryAttachments } from "./ports/memory.ts"
import { createSessions } from "./sessions.ts"

/*
 * What a Prompt carries, through the use cases: kept with its Session,
 * given to the Agent with the Prompt however it goes, and given back by a
 * Stop.
 */

const clock = { now: () => 0, after: () => () => {} }

const setup = async () => {
  const agents = new FakeRuntime()
  const attachments = memoryAttachments()
  const sessions = createSessions({ agents, clock, attachments, epoch: "e1" })
  const { id } = await sessions.open("/home/person/dev/tally")
  return { agents, attachments, sessions, id }
}

const image: NewAttachment = {
  name: "header.png",
  kind: "image",
  mimeType: "image/png",
  data: "iVBORw==",
}

test("a Prompt needs text or an Attachment", async () => {
  const { sessions, id } = await setup()
  await expect(sessions.prompt(id, "  ")).rejects.toThrow(EmptyPrompt)
  await sessions.prompt(id, "", "steer", [image])
})

test("a text file over 256 KB is refused, and nothing of the Prompt is kept", async () => {
  const { agents, sessions, id } = await setup()
  // 256 KB is 87381 groups of three bytes, and one more: "xxx" is "eHh4".
  const big = "eHh4".repeat(87381) + "eHg="
  const ledger = { name: "ledger.csv", kind: "text", mimeType: "text/csv" }
  await expect(
    sessions.prompt(id, "Read this", "steer", [
      { ...ledger, data: big } as NewAttachment,
    ])
  ).rejects.toThrow(TooLarge)
  expect(agents.received).toEqual([])
  const fits = "eHh4".repeat(87381) + "eA=="
  await sessions.prompt(id, "Read this", "steer", [
    { ...ledger, data: fits } as NewAttachment,
  ])
  expect(agents.received).toHaveLength(1)
})

test("a steer gives the Agent what it carries, and so does steering again after a removal", async () => {
  const { agents, sessions, id } = await setup()
  agents.willReply(["Done."], { pause: "before" })
  await sessions.prompt(id, "Add a --json flag")
  await sessions.prompt(id, "Like this", "steer", [image])
  await sessions.prompt(id, "Drop this")
  const hold = sessions.attach(id, undefined, () => {})
  if (hold.catchUp.kind !== "fresh") throw new Error("expected fresh")
  await sessions.removePrompt(id, hold.catchUp.conversation.waiting[1]!.id)
  agents.letReply()
  await expect.poll(() => sessions.list()[0]?.status).toBe("idle")
  const steers = agents.received.filter((r) => r.as === "steer")
  expect(steers.map((r) => [r.text, r.attachments])).toEqual([
    ["Like this", [image]],
  ])
})

test("a Stop gives back what each Waiting Prompt carried", async () => {
  const { agents, sessions, id } = await setup()
  agents.willReply(["Done."], { pause: "before" })
  await sessions.prompt(id, "Add a --json flag")
  await sessions.prompt(id, "This one too", "queue", [image])
  const [returned] = await sessions.stopRun(id)
  expect(returned?.text).toBe("This one too")
  expect(returned?.attachments.map((a) => [a.name, a.kind])).toEqual([
    ["header.png", "image"],
  ])
  expect(sessions.readAttachment(id, returned!.attachments[0]!.id)).toBe(
    image.data
  )
})

test("a deleted Session's Attachments go with it", async () => {
  const { attachments, sessions, id } = await setup()
  await sessions.prompt(id, "Look", "steer", [image])
  const kept = sessions.attach(id, undefined, () => {})
  if (kept.catchUp.kind !== "fresh") throw new Error("expected fresh")
  const item = kept.catchUp.conversation.items[0]
  const attachmentId = item?.kind === "prompt" ? item.attachments![0]!.id : ""
  await sessions.delete(id)
  expect(() => attachments.read(id, attachmentId)).toThrow()
})
