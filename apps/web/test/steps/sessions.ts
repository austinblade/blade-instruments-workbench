import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for features/sessions/, at the `@web` Seam: the Workbench as a
 * person meets it, over a Host whose Agent is scripted in the workbench's
 * words.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

export const sessionSteps: Steps = (step) => {
  step("a Session in {string}", async (path: string) => {
    const w = world()
    w.sessionId = w.host.openSession(path)
    await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
    await poll(() => w.workbench.documentReady).toBe(true)
  })

  step(
    "the Agent will reply {string} and then {string}",
    (first: string, then: string) => {
      world().host.willReply([first, then], "between")
    }
  )

  step("I prompt {string}", async (text: string) => {
    await world().workbench.prompt(text)
  })

  step(
    "the Rail lists {string} under {string}",
    async (name: string, project: string) => {
      await poll(() => world().workbench.rail.sessionsUnder(project)).toContain(
        name
      )
    }
  )

  step(
    "the conversation shows {string} while the Agent is working",
    async (text: string) => {
      const { workbench } = world()
      await poll(() => workbench.agentText).toContain(text)
      expect(workbench.status).toBe("working")
    }
  )

  step(
    "the conversation shows {string} once the Run settles",
    async (text: string) => {
      const { host, workbench } = world()
      // The Agent goes on past "and then", and the Run settles.
      host.letReply()
      await poll(() => workbench.status).toBe("idle")
      expect(workbench.agentText).toContain(text)
    }
  )
}
