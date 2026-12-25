import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for Suggested Prompts at the `@web` Seam: the guess in the empty
 * Composer, and the keys that take or dismiss it, over a Host that has
 * already passed it on; and Suggest a next Prompt in Settings › General.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** What the Composer offers as its guess, if it offers one. */
const suggested = () => world().workbench.composerSuggests

/** Press `key` in the Composer once it is empty. */
async function pressEmpty(key: string) {
  const { workbench } = world()
  await workbench.write("")
  await workbench.press(`{${key}}`)
}

const suggestSwitch = () =>
  page.getByRole("switch", { name: "Suggest a next Prompt" })

export const suggestingSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session whose Run settled, suggesting {string}",
    async (text: string) => {
      const w = world()
      w.sessionId = w.host.openSession("~/dev/tally")
      w.host.happen(
        w.sessionId,
        { type: "prompted", text: "Add a --json flag" },
        { type: "run_started" },
        { type: "message_text", messageId: "m1", text: "Added it." },
        { type: "run_settled" },
        { type: "prompt_suggested", text }
      )
      await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
      await poll(() => w.workbench.sessionOpen).toBe(true)
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I press Tab in the empty Composer", () => pressEmpty("Tab"))
  step("I press ArrowRight in the empty Composer", () =>
    pressEmpty("ArrowRight")
  )
  step("I press Enter in the empty Composer", () => pressEmpty("Enter"))
  step("I press Escape in the empty Composer", () => pressEmpty("Escape"))

  step("I clear the Composer", () => world().workbench.write(""))

  step("I turn off Suggest a next Prompt", async () => {
    await userEvent.click(suggestSwitch())
  })

  // ---- Then ----------------------------------------------------------------

  step("the Composer suggests {string}", async (text: string) => {
    await poll(suggested).toBe(text)
  })

  step(
    ["the Composer suggests nothing", "the Composer still suggests nothing"],
    async () => {
      await poll(suggested).toBeNull()
    }
  )

  step("nothing more is prompted", async () => {
    const { host, sessionId } = world()
    // Long enough for a Prompt sent to have reached the Host.
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(host.prompted(sessionId!)).toHaveLength(1)
  })

  step("the Session is prompted {string} once", async (text: string) => {
    const { host, sessionId } = world()
    await poll(
      () => host.prompted(sessionId!).filter((p) => p.text === text).length
    ).toBe(1)
  })

  step("Suggest a next Prompt is on", async () => {
    await expect.element(suggestSwitch()).toBeChecked()
  })

  step("the Host doesn't suggest Prompts", async () => {
    await poll(() => world().host.settings.suggesting).toBe(false)
  })
}
