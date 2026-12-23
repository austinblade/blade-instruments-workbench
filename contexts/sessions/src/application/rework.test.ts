import { FakeRuntime } from "@workbench/agent-runtime/fake"
import { describe, expect, test } from "vitest"

import { createSessions } from "./sessions.ts"

const clock = { now: () => 1_000, after: () => () => {} }

describe("rework (fork & clone)", () => {
  test("copies attachments into a cloned Session so deleting the original keeps them", async () => {
    const agents = new FakeRuntime()
    const sessions = createSessions({ agents, clock, epoch: "e1" })
    const opened = await sessions.open("/repo")
    const data = "dHJhY2UgbGluZQo="
    await sessions.prompt(opened.id, "Check this", undefined, [
      { name: "trace.log", kind: "text", mimeType: "text/plain", data },
    ])
    await expect
      .poll(() => sessions.list().find((s) => s.id === opened.id)?.status)
      .toBe("idle")

    const cloned = await sessions.clone(opened.id)
    await sessions.delete(opened.id)

    const hold = sessions.attach(cloned.id, undefined, () => {})
    const conversation =
      hold.catchUp.kind === "fresh" ? hold.catchUp.conversation : undefined
    hold.detach()
    const prompt = conversation?.items.find((i) => i.kind === "prompt")
    const att = prompt?.attachments?.[0]
    expect(att?.name).toBe("trace.log")
    expect(sessions.readAttachment(cloned.id, att!.id)).toBe(data)
  })

  test("a fork before the first Prompt carries the original's name until it is prompted", async () => {
    const agents = new FakeRuntime()
    const sessions = createSessions({ agents, clock, epoch: "e1" })
    const opened = await sessions.open("/repo")
    await sessions.prompt(opened.id, "Fix the export flag")
    const nameOf = (id: string) => sessions.list().find((s) => s.id === id)
    await expect.poll(() => nameOf(opened.id)?.status).toBe("idle")

    const forked = await sessions.fork(opened.id, 0)
    expect(forked.name).toBe("Fix the export flag")

    await sessions.prompt(forked.id, "Try it another way")
    expect(nameOf(forked.id)?.name).toBe("Try it another way")
  })
})
