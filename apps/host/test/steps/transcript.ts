import { foldEvents } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for reading a Transcript, at the `@host` Seam: what the Host keeps
 * of what the Agent thought, in the Session's Event Log.
 */

/** The Session's conversation, as its Event Log keeps it. */
const kept = async () =>
  foldEvents((await world().eventLog()).map((logged) => logged.event))

export const transcriptSteps: Steps = (step) => {
  step(
    "a Session whose Agent thinks {string} and then replies {string}",
    async (thought: string, reply: string) => {
      const w = world()
      w.project("~/dev/tally")
      const mine = await w.mine()
      w.sessionId = await mine.open(w.path("~/dev/tally"))
      w.runtime.willReply([{ think: thought }, reply])
      await mine.prompt(w.session(), "Add a --json flag")
      await expect
        .poll(async () => (await w.listed())?.status, { timeout: 3000 })
        .toBe("idle")
    }
  )

  step(
    "its Conversation has the thinking {string} before the Message {string}",
    async (thought: string, reply: string) => {
      const { items } = await kept()
      const thinking = items.findIndex((item) => item.kind === "thinking")
      expect(items[thinking]).toMatchObject({ text: thought })
      expect(items[thinking + 1]).toMatchObject({
        kind: "message",
        text: reply,
      })
      // When it started and ended, by the Host's clock, so a Client can say
      // how long the Agent thought.
      const { startedAt, endedAt } = items[thinking] as {
        startedAt?: number
        endedAt?: number
      }
      expect(startedAt).toBeTypeOf("number")
      expect(endedAt).toBeGreaterThanOrEqual(startedAt!)
    }
  )
}
