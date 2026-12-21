import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for reading a Transcript, at the `@desktop` Seam: a link the Agent
 * wrote, clicked in Desktop's window, opens in the person's own browser.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 10_000 })

/** The name the Session the Scenario is about goes by: its first Prompt. */
const NAME = "find the JSON Lines spec"

export const transcriptSteps: Steps = (step) => {
  step("a Session whose Agent replied {string}", async (reply: string) => {
    const w = world()
    w.project("~/dev/tally")
    await w.openDesktop()
    await w.workbench.shown()
    await w.promptSession("~/dev/tally", NAME, [reply])
    await w.workbench.openNamed("tally", NAME)
    await poll(async () => (await w.workbench.agentText("tally")).length).toBe(
      1
    )
  })

  step("I click the link {string}", (name: string) =>
    world().workbench.clickLink(name)
  )

  step("Desktop opens {string} in my browser", async (url: string) => {
    // As a browser writes it: "https://jsonlines.org/".
    await poll(() => world().openedExternally()).toEqual([new URL(url).href])
  })

  step("the Workbench still shows the Session", async () => {
    const { workbench } = world()
    expect(await workbench.openSessionName()).toBe(NAME)
    expect(await workbench.agentText("tally")).toHaveLength(1)
  })
}
