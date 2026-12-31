import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for Signing in to model providers, at the `@web` Seam: the Set up
 * page, Settings' Accounts and the sign-in dialogs, as a person meets them,
 * over a Host whose Accounts are scripted.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** The Workbench, open on the home Document unless it is open already. */
async function workbench() {
  const w = world()
  if (!w.workbench.started) {
    await w.workbench.start(w.client, "/")
    await poll(() => w.workbench.documentReady).toBe(true)
  }
  return w.workbench
}

/** Settings open on Accounts, from the Rail's foot unless it is open. */
async function settings() {
  const bench = await workbench()
  if (!bench.settingsSection) await bench.openSettingsFromRail()
  if (bench.settingsSection !== "accounts")
    await bench.openSettingsSection("Accounts")
  await poll(() => bench.settingsSection).toBe("accounts")
  return bench
}

export const accountSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("no model provider is signed in", () => {
    world().host.accounts.signOutAll()
  })

  step("I am signed in to {string}", (name: string) => {
    world().host.accounts.signedInTo(name)
  })

  step("I am signed in to {string} alone", (name: string) => {
    const { accounts } = world().host
    accounts.signOutAll()
    accounts.signedInTo(name)
  })

  step("Claude Code is not installed on the Host", () => {
    world().host.accounts.missingApp("Claude Code", "Claude Code")
  })

  // ---- When ----------------------------------------------------------------

  step("I open the Workbench", workbench)

  step("I open Settings from the Document", async () => {
    const bench = await workbench()
    await poll(() => bench.setUpShown).toBe(true)
    await bench.openSettingsFromDocument()
  })

  step("I open Settings", async () => {
    const bench = await workbench()
    if (!bench.settingsSection) await bench.openSettingsFromRail()
    await poll(() => bench.settingsSection).toBeDefined()
  })

  step("I open that Session", async () => {
    const w = world()
    await w.workbench.rail.open(w.sessionId!)
  })

  step("I look for {string}", async (name: string) => {
    await (await settings()).accounts.findProvider(name)
  })

  step("I sign in to {string} through the browser", async (name: string) => {
    const bench = await settings()
    await bench.accounts.pressFor(name, "Sign in")
    await poll(() => bench.accounts.signInTitle).toBe(`Sign in with ${name}`)
  })

  step("I sign in to {string}", async (name: string) => {
    await (await settings()).accounts.pressFor(name, "Sign in")
  })

  step(
    "I sign in to {string} with the token {string}",
    async (name: string, token: string) => {
      const bench = await settings()
      await bench.accounts.pressFor(name, "Token")
      await poll(() => bench.accounts.signInTitle).toBe(`${name} token`)
      await bench.accounts.pasteKey("Token", token)
    }
  )

  step("I paste the code {string}", async (code: string) => {
    await world().workbench.accounts.pasteCode(code)
  })

  // ---- Then ----------------------------------------------------------------

  step("the Document asks me to set up my model providers", async () => {
    await poll(() => world().workbench.setUpShown).toBe(true)
    expect(world().workbench.sessionOpen).toBe(false)
  })

  step("the Rail still lists my Sessions", async () => {
    const w = world()
    // One of mine, opened from another window: the Rail lists it as it
    // would with a provider signed in, and the Document still asks.
    w.host.openSession("~/dev/tally")
    await poll(() => w.workbench.rail.projects).toContain("tally")
    expect(w.workbench.setUpShown).toBe(true)
  })

  step("the Document doesn't ask me to set up my model providers", async () => {
    const bench = world().workbench
    await poll(() => bench.documentReady).toBe(true)
    expect(bench.setUpShown).toBe(false)
  })

  step(
    "Accounts says {string} needs {string} installed",
    async (name: string, app: string) => {
      await poll(() => world().workbench.accounts.providerRow(name)?.says).toBe(
        `Needs ${app}, which isn’t installed on this Host.`
      )
    }
  )

  step("{string} can't be signed in to", (name: string) => {
    expect(world().workbench.accounts.providerRow(name)?.buttons).toEqual([])
  })

  step("Settings shows Accounts", async () => {
    await poll(() => world().workbench.settingsSection).toBe("accounts")
  })

  step(
    "Accounts lists {string} as signed in, above the popular providers",
    async (name: string) => {
      const bench = world().workbench
      await poll(() => bench.accounts.providersIn("signed-in")).toEqual([name])
      expect(bench.accounts.groupBefore("signed-in", "popular")).toBe(true)
      expect(bench.accounts.providersIn("popular")).not.toContain(name)
    }
  )

  step("Accounts lists {string}", async (name: string) => {
    await poll(() => world().workbench.accounts.providersIn("found")).toContain(
      name
    )
  })

  step("Accounts lists {string} as signed in", async (name: string) => {
    const bench = world().workbench
    await poll(() => bench.accounts.providersIn("signed-in")).toContain(name)
    expect(bench.accounts.signInTitle).toBeUndefined()
  })

  step(
    "I am shown the code {string} to enter on GitHub",
    async (code: string) => {
      const bench = world().workbench
      await poll(() => bench.accounts.deviceCode).toEqual({
        code,
        site: "GitHub",
      })
      expect(bench.accounts.signInTitle).toBe("Sign in with GitHub")
    }
  )
}
