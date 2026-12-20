import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for features/desktop/, at the `@desktop` Seam: what Desktop does
 * with Hosts and windows. The Agent is the scripted Host's Fake Runtime.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 10_000 })

const ANOTHER_VERSION = "0.0.0-another"

/** A Host running, with a Session in `path`, of `version`. */
async function hostWithSession(path: string, version?: string) {
  const w = world()
  w.host = await w.startHost(version)
  await w.openSession(w.project(path))
  w.sessionIn = path
}

export const desktopSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("no Host is running", async () => {
    expect(await world().runningHost()).toBeUndefined()
  })

  step("a Host is running with a Session in {string}", (path: string) =>
    hostWithSession(path)
  )

  step(
    "a Host of another version is running with a Session in {string}",
    (path: string) => hostWithSession(path, ANOTHER_VERSION)
  )

  step("Desktop is open on a Session in {string}", async (path: string) => {
    const w = world()
    w.project(path)
    await w.openDesktop()
    await w.workbench.openSession(path)
    w.sessionIn = path
  })

  step("Desktop is open", async () => {
    const w = world()
    await w.openDesktop()
    await w.workbench.shown()
  })

  step("the Agent will reply {string} when I let it", async (text: string) => {
    await world().agent.willReply([text], "before")
  })

  // ---- When ----------------------------------------------------------------

  step("I open Desktop", async () => {
    await world().openDesktop()
  })

  step("I sign in to {string} through the browser", async (name: string) => {
    await world().workbench.signInThroughBrowser(name)
  })

  step("I prompt {string}", async (text: string) => {
    await world().workbench.prompt(text)
  })

  step("I quit Desktop", async () => {
    await world().quitDesktop()
  })

  step("I let the Agent reply", async () => {
    const { agent } = world()
    await poll(() => agent.waiting()).toBe(true)
    await agent.letReply()
  })

  // ---- Then ----------------------------------------------------------------

  step("my browser opens OpenAI's sign-in page", async () => {
    // The Fake Runtime's page for OpenAI, opened in the browser alone.
    await poll(() => world().openedExternally()).toEqual([
      "https://sign-in.example.com/openai",
    ])
  })

  step("a Host is running", async () => {
    const w = world()
    const running = await w.runningHost()
    expect(running).toBeDefined()
    w.host = running
  })

  step("Desktop shows the Workbench from that Host", async () => {
    const { workbench, host } = world()
    expect(await workbench.shown()).toBe(true)
    expect(workbench.origin).toBe(host!.origin)
  })

  step("the Rail lists a Session under {string}", async (name: string) => {
    const { workbench } = world()
    await poll(() => workbench.sessionsUnder(name)).toBeGreaterThan(0)
  })

  step("the conversation shows {string}", async (text: string) => {
    const { workbench, sessionIn } = world()
    const project = sessionIn!.split("/").at(-1)!
    await poll(async () => (await workbench.agentText(project)).join("")).toBe(
      text
    )
  })

  step(
    "Desktop shows the Workbench from a Host of its own version",
    async () => {
      const w = world()
      expect(await w.workbench.shown()).toBe(true)
      const { version } = await w.health(w.workbench.origin)
      expect(version).not.toBe(ANOTHER_VERSION)
      expect(version).toBe(await w.desktopVersion())
      // Replaced: the Host of another version has stopped.
      expect(w.workbench.origin).not.toBe(w.host!.origin)
      await poll(() => w.isRunning(w.host!.pid)).toBe(false)
    }
  )
}
