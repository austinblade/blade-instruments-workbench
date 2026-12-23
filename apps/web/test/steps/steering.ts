import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for steering a Run, at the `@web` Seam: the Composer and the
 * Waiting Prompts as a person uses them, over a Host whose Agent works
 * until a Scenario lets it go on.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

export const steeringSteps: Steps = (step) => {
  step("a Session in {string} whose Agent is working", async (path: string) => {
    const w = world()
    w.sessionId = w.host.openSession(path)
    w.host.startWorking(w.sessionId)
    await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
    await poll(() => w.workbench.status).toBe("working")
  })

  step("a Session whose Run the Host's restart interrupted", () => {
    const w = world()
    w.sessionId = w.host.interruptedSession("~/dev/tally")
  })

  step("I open the Session", async () => {
    const w = world()
    await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  })

  step("I write {string} in the Composer", async (text: string) => {
    await world().workbench.write(text)
  })

  step("I press Enter", async () => {
    await world().workbench.press("{Enter}")
  })

  step("I have queued {string}", async (text: string) => {
    const { workbench } = world()
    await workbench.write(text)
    await workbench.pressComposer("Send")
    await poll(() => workbench.waiting).toContainEqual({
      waiting: "queue",
      text,
    })
  })

  step("the Composer offers {string}", async (label: string) => {
    await poll(() => world().workbench.composerAction).toBe(label)
  })

  step("I press Stop", async () => {
    await world().workbench.pressComposer("Stop")
  })

  step("the Document lists {string} as queued", async (text: string) => {
    await poll(() => world().workbench.waiting).toContainEqual({
      waiting: "queue",
      text,
    })
  })

  step("the Composer holds {string}", async (text: string) => {
    await poll(() => world().workbench.composerText).toBe(text)
  })

  step("the Transcript ends {string}", async (text: string) => {
    await poll(() => world().workbench.transcriptEnd).toBe(text)
  })
}
