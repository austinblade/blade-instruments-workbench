import { expect } from "vitest"
import { userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for Updating the Workbench, at the `@web` Seam: the Rail's foot
 * and General in Settings, over a Desktop whose Updates a Scenario says
 * (fake-desktop.ts). Without one, the Workbench is in a browser.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

const settings = () => world().workbench.settings

/** The Workbench, open on the home Document unless it is open already. */
async function opened() {
  const { workbench, client } = world()
  if (!workbench.started) {
    await workbench.start(client, "/")
    await poll(() => workbench.documentReady).toBe(true)
  }
  return workbench
}

/** The Workbench open at General in Settings, from the Rail's foot. */
async function atGeneral() {
  const workbench = await opened()
  if (!workbench.settingsSection) await workbench.openSettingsFromRail()
  await poll(() => workbench.settingsSection).toBe("general")
}

/** The Settings button that reads `text`, once General shows. */
async function button(text: string) {
  await poll(() => settings().generalText).toBeDefined()
  return settings().button(text)
}

export const updateSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("Desktop has downloaded version {string}", async (version: string) => {
    world().inDesktop().downloaded(version)
    await opened()
  })

  step(
    "Desktop couldn't install version {string}: {string}",
    async (version: string, reason: string) => {
      world().inDesktop().couldNotInstall(version, reason)
      await opened()
    }
  )

  step("Desktop is downloading version {string}", (version: string) => {
    world().inDesktop().downloading(version)
  })

  step("Desktop downloads updates automatically", () => {
    world().inDesktop().automatic = true
  })

  // These two set up a check: General is open, where I make it.
  step("automatic downloads are off", async () => {
    world().inDesktop().automatic = false
    await atGeneral()
  })

  step("no newer version is published", async () => {
    world().inDesktop().publish(undefined)
    await atGeneral()
  })

  step("version {string} is published", (version: string) => {
    world().inDesktop().publish(version)
  })

  step("the Agent is working in {string}", (name: string) => {
    const w = world()
    w.sessionId = w.host.workingSession("~/dev/workbench", name)
  })

  step("the Agent asks me a Question in {string}", (name: string) => {
    const w = world()
    w.sessionId = w.host.askingSession("~/dev/tally", "Delete dist?", [
      "Yes",
      "No",
    ])
    w.host.happen(w.sessionId, { type: "renamed", name })
  })

  step("the Workbench is open in a browser", async () => {
    expect(world().desktop).toBeUndefined()
    await opened()
  })

  // ---- When ----------------------------------------------------------------

  step("I turn off {string}", async (name: string) => {
    await atGeneral()
    await poll(() => settings().switchNamed(name)).toBeTruthy()
    const toggle = settings().switchNamed(name)!
    expect(toggle.getAttribute("aria-checked")).toBe("true")
    await userEvent.click(toggle)
  })

  step("I reopen the Workbench", async () => {
    const { workbench } = world()
    await workbench.stop()
    await opened()
  })

  // ---- Then ----------------------------------------------------------------

  step("the Rail's foot says {string}", async (text: string) => {
    await poll(
      () => document.querySelector("[data-rail-foot]")?.textContent
    ).toContain(text)
  })

  step("no dialog is open", () => {
    expect(document.querySelector("[role=dialog]")).toBeNull()
  })

  step("General says {string}", async (text: string) => {
    await poll(() => settings().generalText).toContain(text)
  })

  step(
    "General says it can restart once {string} finishes",
    async (name: string) => {
      await poll(() => settings().generalText).toContain(
        `You can restart once the Agent finishes in “${name}”.`
      )
    }
  )

  step(
    "General doesn't show {string} until I open {string}",
    async (text: string, details: string) => {
      await poll(() => settings().generalText).toBeDefined()
      expect(settings().generalText).not.toContain(text)
      expect(await settings().choose(details)).toBe(true)
      await poll(() => settings().generalText).toContain(text)
    }
  )

  step("General offers {string}", async (text: string) => {
    await poll(async () => await button(text)).toBeDefined()
  })

  step("General offers no {string}", async (text: string) => {
    expect(await button(text)).toBeUndefined()
  })

  step("{string} is disabled", async (text: string) => {
    await atGeneral()
    await poll(async () => (await button(text))?.hasAttribute("disabled")).toBe(
      true
    )
  })

  step("{string} is enabled", async (text: string) => {
    await atGeneral()
    await poll(async () => (await button(text))?.hasAttribute("disabled")).toBe(
      false
    )
  })

  step("{string} is off", async (name: string) => {
    await atGeneral()
    await poll(() =>
      settings().switchNamed(name)?.getAttribute("aria-checked")
    ).toBe("false")
  })
}
