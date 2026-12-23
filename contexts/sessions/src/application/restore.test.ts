import { FakeRuntime } from "@workbench/agent-runtime/fake"
import type { Event } from "@workbench/host-api"
import { expect, test } from "vitest"

import type { SessionStore } from "./ports/index.ts"
import { createSessions } from "./sessions.ts"

/*
 * Sessions outlive the Host (adr/0010): a new Host over the same Session
 * Store has every Session as it was, asleep until it is used.
 */

const TALLY = "/home/person/dev/tally"

/** A Session Store in memory, which outlives the Hosts a test makes. */
function memoryStore(): SessionStore {
  const logs = new Map<string, Event[]>()
  return {
    load: () => [...logs].map(([id, events]) => ({ id, events: [...events] })),
    append(id, event) {
      logs.set(id, [...(logs.get(id) ?? []), event])
    },
    remove: (id) => void logs.delete(id),
  }
}

/** A Host: the sessions context on a new Fake Runtime, over `store`. */
function host(
  store: SessionStore,
  epoch: string,
  options: Pick<Parameters<typeof createSessions>[0], "folders"> = {}
) {
  const agents = new FakeRuntime({ signedIn: ["anthropic"] })
  // A clock where no time passes.
  const clock = { now: () => 0, after: () => () => {} }
  const sessions = createSessions({ agents, clock, store, epoch, ...options })
  return { agents, sessions }
}

const conversationOf = (
  sessions: ReturnType<typeof host>["sessions"],
  id: string
) => {
  const { catchUp } = sessions.attach(id, undefined, () => {})
  if (catchUp.kind !== "fresh") throw new Error("A new Host catches up fresh")
  return catchUp.conversation
}

/** A Session in `store` where I asked something and the Agent replied. */
async function replied(store: SessionStore) {
  const { agents, sessions } = host(store, "e1")
  agents.willReply(["Done."])
  const { id } = await sessions.open(TALLY)
  await sessions.prompt(id, "Add a --json flag")
  await expect.poll(() => sessions.list()[0]?.status).toBe("idle")
  return id
}

test("a new Host has every Session as it was, and starts no Agent", async () => {
  const store = memoryStore()
  const id = await replied(store)
  const { agents, sessions } = host(store, "e2")
  expect(sessions.list()).toEqual([
    {
      id,
      project: TALLY,
      name: "Add a --json flag",
      status: "idle",
      pinned: false,
      archived: false,
      activeAt: 0,
      unread: true,
      question: null,
      model: expect.objectContaining({ providerId: "anthropic" }),
    },
  ])
  expect(conversationOf(sessions, id).items).toMatchObject([
    { kind: "prompt", text: "Add a --json flag" },
    { kind: "message", text: "Done." },
  ])
  expect(await agents.list()).toEqual([])
})

test("prompting a restored Session resumes its Agent first, on its Model", async () => {
  const store = memoryStore()
  const id = await replied(store)
  const { agents, sessions } = host(store, "e2")
  await sessions.prompt(id, "Now add --csv")
  expect(agents.resumed).toEqual([{ sessionId: id, directory: TALLY }])
  await expect
    .poll(() => agents.received.map((r) => r.text))
    .toEqual(["Now add --csv"])
  expect(agents.requests[0]?.model).toMatchObject({ providerId: "anthropic" })
  expect(agents.requests[0]?.model).toEqual(conversationOf(sessions, id).model)
})

test("a Session the Agent Runtime can't resume refuses Prompts, and stays readable", async () => {
  const store = memoryStore()
  const id = await replied(store)
  const { agents, sessions } = host(store, "e2")
  agents.resumes = false
  await expect(sessions.prompt(id, "Now add --csv")).rejects.toThrow(
    "This Session's Agent can't be resumed"
  )
  expect(conversationOf(sessions, id).items).toHaveLength(2)
  expect(sessions.list()[0]?.status).toBe("idle")
})

test("a Run the Host stopped in ends Interrupted, and what waited goes after the next Prompt", async () => {
  const store = memoryStore()
  const first = host(store, "e1")
  first.agents.willReply(["Done."], { pause: "before" })
  const { id } = await first.sessions.open(TALLY)
  await first.sessions.prompt(id, "Add a --json flag")
  await first.sessions.prompt(id, "Use the row builder", "steer")
  await first.sessions.prompt(id, "Update the README", "queue")

  const { agents, sessions } = host(store, "e2")
  expect(sessions.list()[0]?.status).toBe("idle")
  const conversation = conversationOf(sessions, id)
  expect(conversation.items.at(-1)).toEqual({ kind: "interrupted" })
  expect(conversation.waiting.map((w) => [w.text, w.waiting])).toEqual([
    ["Use the row builder", "queue"],
    ["Update the README", "queue"],
  ])
  // The Interrupted mark is kept, so a third Host doesn't add another.
  expect(store.load()[0]?.events.at(-1)).toEqual({
    type: "run_settled",
    interrupted: true,
    at: expect.any(Number),
  })

  await sessions.prompt(id, "Start with the tests")
  await expect
    .poll(() => agents.received.map((r) => r.text))
    .toEqual([
      "Start with the tests",
      "Use the row builder",
      "Update the README",
    ])
})

test("once the Host closes, nothing its Agents still say is kept", async () => {
  const store = memoryStore()
  const { agents, sessions } = host(store, "e1")
  agents.willReply(["Done."], { pause: "before" })
  const { id } = await sessions.open(TALLY)
  await sessions.prompt(id, "Add a --json flag")
  await sessions.prompt(id, "Update the README", "queue")
  const kept = store.load()[0]!.events.length
  sessions.close()
  // Closing the Agent Runtime settles the Run, as pi's exit does.
  await agents.stop(id)
  expect(store.load()[0]!.events).toHaveLength(kept)
  expect(agents.received.map((r) => r.text)).toEqual(["Add a --json flag"])
})

test("a Session kept under a symlinked folder is listed by its real one", async () => {
  const store = memoryStore()
  const linked = "/home/person/link/tally"
  const { sessions: first } = host(store, "e1")
  await first.open(linked)
  const real = async (folder: string) => folder.replace("/link/", "/dev/")
  const { sessions } = host(store, "e2", { folders: { real } })
  await expect.poll(() => sessions.list()[0]?.project).toBe(TALLY)
})
