import type { Conversation, ResultOf } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for reworking a conversation (fork, clone, export HTML) at the
 * `@host` Seam.
 */

let originalId: string | undefined
let branchedId: string | undefined
let exported: ResultOf<"export_session"> | undefined

/** Map Scenario paths like "/repo" into this Scenario's temporary home. */
const inHome = (project: string) =>
  project.startsWith("/") ? `~${project}` : project

const openIn = async (project: string) => {
  const client = await world().mine()
  const id = await client.open(world().project(inHome(project)))
  originalId = id
  world().sessionId = id
  return { client, id }
}

const conversationOf = async (sessionId: string): Promise<Conversation> => {
  const hold = await (await world().mine()).attach(sessionId)
  try {
    return hold.conversation
  } finally {
    await hold.detach()
  }
}

const waitIdle = async (sessionId: string) => {
  await expect
    .poll(async () => (await conversationOf(sessionId)).status)
    .toBe("idle")
}

export const reworkSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session in {string} with two completed Prompts {string} and {string}",
    async (project: string, first: string, second: string) => {
      const { client, id } = await openIn(project)
      world().runtime.willReply([`Reply to ${first}`])
      await client.prompt(id, first)
      await waitIdle(id)
      world().runtime.willReply([`Reply to ${second}`])
      await client.prompt(id, second)
      await waitIdle(id)
    }
  )

  step(
    "a Session in {string} with a completed Prompt {string}",
    async (project: string, first: string) => {
      const { client, id } = await openIn(project)
      world().runtime.willReply([`Reply to ${first}`])
      await client.prompt(id, first)
      await waitIdle(id)
    }
  )

  step("a Session named {string}", async (name: string) => {
    const { client, id } = await openIn("/repo")
    world().runtime.willReply([`Reply to ${name}`])
    await client.prompt(id, name)
    await waitIdle(id)
  })

  step("I forked the Session before the second Prompt", async () => {
    branchedId = await (await world().mine()).forkSession(originalId!, 1)
  })

  step(
    "a Session in {string} whose Agent is working on {string}",
    async (project: string, text: string) => {
      const { client, id } = await openIn(project)
      world().runtime.willReply(["Done."], { pause: "before" })
      await client.prompt(id, text)
      await expect
        .poll(async () => (await conversationOf(id)).status)
        .toBe("working")
    }
  )

  step(
    "a Session named {string} with a Prompt, Thinking, a Tool Call, and a reply",
    async (name: string) => {
      const { client, id } = await openIn("/repo")
      await client.renameSession(id, name)
      world().runtime.willReply([
        { think: "Checking client.ts" },
        {
          tool: "read",
          target: "client.ts",
          output: "export class Client {}",
        },
        "Found the reconnect bug.",
      ])
      await client.prompt(id, "Why does reconnect fail?")
      await waitIdle(id)
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I fork the Session before the second Prompt", async () => {
    branchedId = await (await world().mine()).forkSession(originalId!, 1)
  })

  step("I fork the Session before the first Prompt", async () => {
    branchedId = await (await world().mine()).forkSession(originalId!, 0)
  })

  step("I fork it before its first Prompt", async () => {
    branchedId = await (await world().mine()).forkSession(originalId!, 0)
  })

  step("I try to fork the Session before the first Prompt", async () => {
    world().refused = undefined
    try {
      await (await world().mine()).forkSession(originalId!, 0)
    } catch (error) {
      world().refused = (error as Error).message
    }
  })

  step("I clone the Session", async () => {
    branchedId = await (await world().mine()).cloneSession(originalId!)
  })

  step("I try to clone the Session", async () => {
    world().refused = undefined
    try {
      await (await world().mine()).cloneSession(originalId!)
    } catch (error) {
      world().refused = (error as Error).message
    }
  })

  step("I export the Session as HTML", async () => {
    exported = await (await world().mine()).exportSession(originalId!)
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "a new Session opens in {string} forked from the original",
    async (project: string) => {
      expect(branchedId).toBeDefined()
      expect(branchedId).not.toBe(originalId)
      const sessions = await (await world().mine()).listSessions()
      const branched = sessions.find((s) => s.id === branchedId)
      expect(branched).toBeDefined()
      expect(branched!.project).toBe(world().path(inHome(project)))
      expect(branched!.forkedFrom).toBe(originalId)
    }
  )

  step("the new Session has only the first Prompt and its reply", async () => {
    const conv = await conversationOf(branchedId!)
    const prompts = conv.items.filter((i) => i.kind === "prompt")
    const replies = conv.items.filter((i) => i.kind === "message")
    expect(prompts.map((p) => p.text)).toEqual(["First"])
    expect(replies.map((r) => r.text)).toEqual(["Reply to First"])
  })

  step("the original Session still has both Prompts", async () => {
    const conv = await conversationOf(originalId!)
    const prompts = conv.items.filter((i) => i.kind === "prompt")
    expect(prompts.map((p) => p.text)).toEqual(["First", "Second"])
  })

  step("the new Session has no Prompts yet", async () => {
    const conv = await conversationOf(branchedId!)
    expect(conv.items.filter((i) => i.kind === "prompt")).toEqual([])
  })

  step(
    "the forked Session still has only the first Prompt and its reply",
    async () => {
      const conv = await conversationOf(branchedId!)
      expect(
        conv.items.filter((i) => i.kind === "prompt").map((p) => p.text)
      ).toEqual(["First"])
      expect(
        conv.items.filter((i) => i.kind === "message").map((m) => m.text)
      ).toEqual(["Reply to First"])
    }
  )

  step(
    "the forked Session still names the original as its parent",
    async () => {
      const sessions = await (await world().mine()).listSessions()
      expect(sessions.find((s) => s.id === branchedId)?.forkedFrom).toBe(
        originalId
      )
      const conv = await conversationOf(branchedId!)
      expect(conv.forkedFrom).toBe(originalId)
    }
  )

  step(
    "prompting the forked Session continues from the first Prompt",
    async () => {
      const client = await world().mine()
      world().runtime.willReply(["Reply to Alternative"])
      await client.prompt(branchedId!, "Alternative")
      await waitIdle(branchedId!)
      expect(world().runtime.resumed.map((r) => r.sessionId)).toContain(
        branchedId
      )
      const conv = await conversationOf(branchedId!)
      expect(
        conv.items.filter((i) => i.kind === "prompt").map((p) => p.text)
      ).toEqual(["First", "Alternative"])
    }
  )

  step("the fork is named {string}", async (name: string) => {
    const sessions = await (await world().mine()).listSessions()
    expect(sessions.find((s) => s.id === branchedId)?.name).toBe(name)
  })

  step("the Host refuses because a Run is going", () => {
    expect(world().refused).toMatch(/Run/)
  })

  step("the new Session has both Prompts and their replies", async () => {
    const conv = await conversationOf(branchedId!)
    expect(
      conv.items.filter((i) => i.kind === "prompt").map((p) => p.text)
    ).toEqual(["First", "Second"])
    expect(
      conv.items.filter((i) => i.kind === "message").map((m) => m.text)
    ).toEqual(["Reply to First", "Reply to Second"])
  })

  step("the original Session stays untouched", async () => {
    const conv = await conversationOf(originalId!)
    expect(
      conv.items.filter((i) => i.kind === "prompt").map((p) => p.text)
    ).toEqual(["First", "Second"])
  })

  step(
    "the export is a self-contained HTML document titled {string}",
    (title: string) => {
      expect(exported).toBeDefined()
      expect(exported!.filename).toBe("token-refresh.html")
      expect(exported!.html).toMatch(/^<!doctype html>/i)
      expect(exported!.html).toContain(`<title>${title}</title>`)
      expect(exported!.html).not.toMatch(/<script/i)
    }
  )

  step("the export includes the Prompt, Thinking, Tool Call, and reply", () => {
    const html = exported!.html
    expect(html).toContain("Why does reconnect fail?")
    expect(html).toContain("Checking client.ts")
    expect(html).toContain("client.ts")
    expect(html).toContain("Found the reconnect bug.")
  })
}
