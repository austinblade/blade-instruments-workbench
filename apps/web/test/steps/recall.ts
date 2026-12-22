import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for recalling a Prompt, at the `@web` Seam: the Composer's ↑ and ↓
 * as a person presses them, over Sessions the Host already holds Prompts
 * for, sent before the Scenario opened them.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** The Session a Scenario is about, open as the Document. */
async function openIt() {
  const w = world()
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
}

/** Press `key` in the Composer's field. */
async function press(key: string) {
  await world().workbench.press(`{${key}}`)
}

export const recallSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    [
      "a Session I prompted {string}, then {string}",
      "a Session I prompted {string}, then {string} again",
    ],
    async (...texts: string[]) => {
      const w = world()
      w.sessionId = w.host.openSession("~/dev/tally")
      for (const [i, text] of texts.entries())
        w.host.happen(
          w.sessionId,
          { type: "prompted", text },
          { type: "run_started" },
          { type: "message_text", messageId: `m${i}`, text: "Done." },
          { type: "run_settled" }
        )
      await openIt()
    }
  )

  step("a Session whose Agent is working on {string}", async (text: string) => {
    const w = world()
    w.sessionId = w.host.workingSession("~/dev/tally", text)
    await openIt()
    await poll(() => w.workbench.status).toBe("working")
  })

  // ---- When ----------------------------------------------------------------

  step("I press ArrowUp in the empty Composer", async () => {
    await world().workbench.write("")
    await press("ArrowUp")
  })

  step("I press ArrowUp", () => press("ArrowUp"))
  step("I press ArrowDown", () => press("ArrowDown"))

  step("I start a Session", async () => {
    const w = world()
    w.sessionId = w.host.openSession("~/dev/tally")
    // The Rail lists it once the Host has told the Workbench of it.
    await poll(() =>
      w.workbench.rail.open(w.sessionId!).then(
        () => true,
        () => false
      )
    ).toBe(true)
    await poll(() =>
      document
        .querySelector("[data-document=session][data-status]")
        ?.getAttribute("data-session")
    ).toBe(w.sessionId)
  })

  step("I steer it with {string}", async (text: string) => {
    const { workbench } = world()
    await workbench.write(text)
    await workbench.press("{Alt>}{Enter}{/Alt}")
    await poll(() => workbench.waiting).toContainEqual({
      waiting: "steer",
      text,
    })
  })

  step("the Run settles", async () => {
    const { host, workbench } = world()
    host.letReply()
    // With its Session open, it settles there too.
    if (workbench.sessionOpen) await poll(() => workbench.status).toBe("idle")
  })

  step("I open the Workbench again", async () => {
    await world().workbench.stop()
    await openIt()
  })

  // ---- Then ----------------------------------------------------------------

  step("the Composer is empty", async () => {
    await poll(() => world().workbench.composerText).toBe("")
    expect(world().workbench.composer.attached).toEqual([])
  })

  step("the Session is prompted {string}", async (text: string) => {
    const { host, sessionId } = world()
    // Once by the Scenario's Given, and again now.
    await poll(
      () => host.prompted(sessionId!).filter((p) => p.text === text).length
    ).toBe(2)
  })
}
