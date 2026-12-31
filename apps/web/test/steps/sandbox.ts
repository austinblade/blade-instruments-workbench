import { expect } from "vitest"
import { userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for features/sessions/sandbox-the-agent.feature, at the `@web`
 * Seam: the lock in the Composer, the warning over an unsandboxed Session,
 * and the Sandbox View the lock opens in the Canvas. The fake Host lists
 * each Session's sandbox as the real one does.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

const session = () =>
  document.querySelector<HTMLElement>("[data-document=session][data-status]")

/** The lock in the open Session's Composer. */
const lock = () =>
  session()?.querySelector<HTMLButtonElement>("button[data-sandbox-lock]")

/** The warning over an unsandboxed Session. */
const warning = () =>
  session()?.querySelector<HTMLElement>("[data-sandbox-warning]")

/** The Sandbox View, in the Canvas. */
const view = () => document.querySelector<HTMLElement>("[data-sandbox-view]")

/** What one answer of the Sandbox View reads: changes, reads, reaches, can't. */
const answer = (name: string) =>
  view()
    ?.querySelector(`[data-answer="${name}"]`)
    ?.textContent?.replace(/\s+/g, " ")
    .trim()

/** The row of the Sandbox View that names `host`, under whom it is for. */
const site = (host: string) =>
  view()?.querySelector<HTMLElement>(
    `[data-answer="reaches"] [data-site="${host}"]`
  )

export const sandboxSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("the sandbox is on", () => {
    world().host.sandboxed = true
  })

  step("Agents reach Anthropic", () => {
    world().host.providerSites = [
      { host: "api.anthropic.com", for: "Anthropic" },
      { host: "platform.claude.com", for: "Anthropic" },
    ]
  })

  step("Agents reach Claude Code with a stand-in", () => {
    world().host.providerSites = [
      { host: "api.anthropic.com", for: "Claude Code", standIn: true },
    ]
  })

  step("the sandbox is off", () => {
    world().host.sandboxed = false
  })

  // ---- When ----------------------------------------------------------------

  step("I click the lock", async () => {
    await poll(lock).toBeTruthy()
    await userEvent.click(lock()!)
  })

  // ---- Then ----------------------------------------------------------------

  step("the Composer shows the lock as {string}", async (label: string) => {
    await poll(() => lock()?.getAttribute("aria-label")).toBe(label)
  })

  step("no warning says the Agent isn't sandboxed", async () => {
    await poll(lock).toBeTruthy()
    expect(warning()).toBeFalsy()
  })

  step(
    "a warning says the Agent can read and change anything I can",
    async () => {
      await poll(() => warning()?.textContent).toMatch(
        /can read and change anything you can/
      )
    }
  )

  step(
    "the Sandbox View says the Agent changes {string}",
    async (name: string) => {
      await poll(() => answer("changes")).toMatch(new RegExp(`Changes ${name}`))
    }
  )

  step(
    "the Sandbox View says the Agent changes {string} and its tools' caches",
    async (name: string) => {
      await poll(() => answer("changes")).toMatch(
        new RegExp(`Changes ${name}.*its tools[’'] caches`)
      )
    }
  )

  step(
    "the Sandbox View says the Agent can't touch the rest of my home",
    async () => {
      await poll(() => answer("cant")).toMatch(
        /Can[’']t touch the rest of your home/
      )
    }
  )

  step(
    "the Sandbox View says the Agent reaches {string}",
    async (names: string) => {
      await poll(() => answer("reaches")).toContain(`Reaches ${names}`)
    }
  )

  step(
    "the Sandbox View lists {string} for {word}",
    async (host: string, name: string) => {
      await poll(() => site(host)?.dataset.for).toBe(name)
    }
  )

  step(
    "the Sandbox View lists {string} for Claude Code, with a stand-in",
    async (host: string) => {
      await poll(() => site(host)?.dataset.for).toBe("Claude Code")
      expect(site(host)?.dataset.standIn).toBe("")
      expect(site(host)?.textContent).toMatch(/stand-in key/)
    }
  )

  step(
    "the Sandbox View says the Agent holds a stand-in for Claude Code's key",
    async () => {
      await poll(() => answer("cant")).toMatch(
        /Your key for Claude Code\s*holds a stand-in/
      )
    }
  )

  step("the Sandbox View says the Agent can't touch my Keychain", async () => {
    await poll(() => answer("cant")).toMatch(/Your Keychain\s*no access/)
  })

  step("the Sandbox View says the Agent can't touch other sites", async () => {
    await poll(() => answer("cant")).toMatch(/Any other site/)
  })

  step("the Sandbox View says the Agent is not sandboxed", async () => {
    await poll(() => view()?.dataset.state).toBe("unsandboxed")
    expect(view()?.textContent).toMatch(/Not sandboxed/)
  })
}
