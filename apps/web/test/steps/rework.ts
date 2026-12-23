import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import { setDownloadHandler } from "@/modules/conversation"

import {
  activeSubmenu,
  currentSessionId,
  menuItem,
  openForksSubmenu,
  openSessionMenu,
  promptButton,
  promptTexts,
} from "../rework-view"
import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for reworking a conversation at the `@web` Seam: Prompt actions
 * (Copy, Edit and send again, Send again, Fork from here), the Document's
 * Session menu (Rename, Forks, Clone, Export as HTML), and lineage links.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

let downloaded: { filename: string; html: string } | undefined
const namedIds = new Map<string, string>()

const railSessionNames = () => world().workbench.rail.sessionsUnder("tally")

async function openSession(id: string) {
  const w = world()
  w.sessionId = id
  await w.workbench.start(w.client, `/sessions/${id}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
}

export const reworkSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session named {string} with Prompts {string} and {string}",
    async (name: string, first: string, second: string) => {
      const w = world()
      const id = w.host.openSession("~/dev/tally")
      w.host.happen(
        id,
        { type: "renamed", name },
        { type: "prompted", text: first },
        { type: "run_started" },
        { type: "message_text", messageId: "m1", text: `Reply to ${first}` },
        { type: "run_settled" },
        { type: "prompted", text: second },
        { type: "run_started" },
        { type: "message_text", messageId: "m2", text: `Reply to ${second}` },
        { type: "run_settled" }
      )
      namedIds.set(name, id)
      await openSession(id)
    }
  )

  step(
    "a Session named {string} with Prompt {string}, then {string} carrying {string}",
    async (name: string, first: string, second: string, file: string) => {
      const w = world()
      const id = w.host.openSession("~/dev/tally")
      const [kept] = w.host.agent.attachments.keep([
        {
          name: file,
          kind: "text",
          mimeType: "text/plain",
          data: btoa("trace line\n"),
        },
      ])
      w.host.happen(
        id,
        { type: "renamed", name },
        { type: "prompted", text: first },
        { type: "run_started" },
        { type: "message_text", messageId: "m1", text: `Reply to ${first}` },
        { type: "run_settled" },
        { type: "prompted", text: second, attachments: [kept] },
        { type: "run_started" },
        { type: "message_text", messageId: "m2", text: `Reply to ${second}` },
        { type: "run_settled" }
      )
      namedIds.set(name, id)
      await openSession(id)
    }
  )

  step("a Session with Prompt {string}", async (text: string) => {
    const w = world()
    const id = w.host.openSession("~/dev/tally")
    w.host.happen(
      id,
      { type: "prompted", text },
      { type: "run_started" },
      { type: "message_text", messageId: "m1", text: "Done." },
      { type: "run_settled" }
    )
    await openSession(id)
  })

  step("a Session named {string}", async (name: string) => {
    const w = world()
    const id = w.host.openSession("~/dev/tally")
    w.host.happen(id, { type: "renamed", name })
    namedIds.set(name, id)
    await openSession(id)
  })

  step("a Session named {string} with no forks", async (name: string) => {
    const w = world()
    const id = w.host.openSession("~/dev/tally")
    w.host.happen(id, { type: "renamed", name })
    namedIds.set(name, id)
    await openSession(id)
  })

  step(
    "a Session named {string} forked into {string}, which was forked into {string}",
    async (root: string, branchA: string, branchB: string) => {
      const w = world()
      const rootId = w.host.openSession("~/dev/tally")
      w.host.happen(rootId, { type: "renamed", name: root })
      const aId = w.host.openSession("~/dev/tally", undefined, rootId)
      w.host.happen(aId, { type: "renamed", name: branchA })
      const bId = w.host.openSession("~/dev/tally", undefined, aId)
      w.host.happen(bId, { type: "renamed", name: branchB })
      namedIds.set(root, rootId)
      namedIds.set(branchA, aId)
      namedIds.set(branchB, bId)
    }
  )

  step(
    "a Session named {string} whose Agent is working on {string}",
    async (name: string, text: string) => {
      const w = world()
      const id = w.host.workingSession("~/dev/tally", text)
      w.host.happen(id, { type: "renamed", name })
      namedIds.set(name, id)
      await openSession(id)
      await poll(() => w.workbench.status).toBe("working")
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I choose Fork from here on {string}", async (text: string) => {
    const before = currentSessionId()
    await userEvent.click(promptButton(text, "Fork from here"))
    await poll(() => currentSessionId()).not.toBe(before)
  })

  step("I click {string}", async (label: string) => {
    await userEvent.click(page.getByRole("button", { name: label }))
  })

  step("I choose Edit and send again on {string}", async (text: string) => {
    const before = currentSessionId()
    await userEvent.click(promptButton(text, "Edit and send again"))
    await poll(() => currentSessionId()).not.toBe(before)
  })

  step(
    "I change the Composer to {string} and press Enter",
    async (text: string) => {
      await world().workbench.write(text)
      await world().workbench.press("{Enter}")
    }
  )

  step("I choose Send again on {string}", async (text: string) => {
    const before = currentSessionId()
    await userEvent.click(promptButton(text, "Send again"))
    await poll(() => currentSessionId()).not.toBe(before)
  })

  step("I choose Copy on {string}", async (text: string) => {
    await userEvent.click(promptButton(text, "Copy prompt"))
  })

  step("I open the Session menu", async () => {
    await openSessionMenu()
  })

  step("I open the Session menu and choose Clone", async () => {
    const before = currentSessionId()
    await openSessionMenu()
    await userEvent.click(menuItem("Clone"))
    await poll(() => currentSessionId()).not.toBe(before)
  })

  step("I open the Session menu and choose Rename", async () => {
    await openSessionMenu()
    await userEvent.click(menuItem("Rename"))
    await poll(() => Boolean(document.querySelector("[role=dialog]"))).toBe(
      true
    )
  })

  step("I save the name {string}", async (name: string) => {
    const input = document.querySelector<HTMLInputElement>(
      "[role=dialog] input"
    )
    if (!input) throw new Error("No Rename input")
    // The dialog focuses its input a frame after it opens, selecting the
    // name; typing before then would be typed over.
    await poll(() => document.activeElement).toBe(input)
    await userEvent.fill(input, name)
    await userEvent.click(page.getByRole("button", { name: "Save" }))
    await poll(() => Boolean(document.querySelector("[role=dialog]"))).toBe(
      false
    )
  })

  step(
    "I open {string} and open Forks in the Session menu",
    async (name: string) => {
      await openSession(namedIds.get(name)!)
      await openForksSubmenu()
    }
  )

  step("I open Forks in the Session menu", async () => {
    await openForksSubmenu()
  })

  step("I choose {string} in Forks", async (name: string) => {
    const sub = activeSubmenu()
    const item = [...sub.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
      (el) => el.textContent?.includes(name)
    )
    if (!item) throw new Error(`No fork item "${name}"`)
    await userEvent.click(item)
  })

  step("I open the Session menu and choose Export as HTML", async () => {
    downloaded = undefined
    setDownloadHandler((filename, html) => {
      downloaded = { filename, html }
    })
    await openSessionMenu()
    await userEvent.click(menuItem("Export as HTML"))
    await poll(() => downloaded).toBeDefined()
    setDownloadHandler(undefined)
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the new Session is open with only {string} in the Transcript",
    async (only: string) => {
      await poll(promptTexts).toEqual([only])
    }
  )

  step("the Transcript shows a link {string}", async (text: string) => {
    await poll(
      () => document.querySelector("[data-lineage]")?.textContent ?? ""
    ).toContain(text)
  })

  step("the Rail keeps both Sessions", async () => {
    await poll(() => railSessionNames().length).toBeGreaterThanOrEqual(2)
  })

  step("{string} is open again", async (name: string) => {
    await poll(currentSessionId).toBe(namedIds.get(name))
  })

  step("{string} is open", async (name: string) => {
    await poll(currentSessionId).toBe(namedIds.get(name))
  })

  step(
    "the Composer reads {string} with attachment {string}",
    async (text: string, file: string) => {
      await poll(() => world().workbench.composerText).toBe(text)
      await poll(() =>
        world().workbench.composer.attached.map((a) => a.name)
      ).toContain(file)
    }
  )

  step(
    "the new Session is prompted {string} with {string}",
    async (text: string, file: string) => {
      const id = currentSessionId()!
      await poll(() => world().host.prompted(id).at(-1)?.text).toBe(text)
      expect(
        world()
          .host.prompted(id)
          .at(-1)
          ?.attachments.map((a) => a.name)
      ).toContain(file)
    }
  )

  step(
    "{string} still has its original {string} Prompt",
    (name: string, text: string) => {
      const id = namedIds.get(name)!
      expect(
        world()
          .host.prompted(id)
          .map((p) => p.text)
      ).toContain(text)
    }
  )

  step(
    "the new Session is open and prompted {string} with {string}",
    async (text: string, file: string) => {
      const id = currentSessionId()!
      await poll(() => world().host.prompted(id).at(-1)?.text).toBe(text)
      expect(
        world()
          .host.prompted(id)
          .at(-1)
          ?.attachments.map((a) => a.name)
      ).toContain(file)
    }
  )

  step("{string} stays untouched in the Rail", (name: string) => {
    expect(railSessionNames()).toContain(name)
  })

  step("Edit, Retry, and Fork on {string} are disabled", (text: string) => {
    expect(promptButton(text, "Edit and send again").disabled).toBe(true)
    expect(promptButton(text, "Send again").disabled).toBe(true)
    expect(promptButton(text, "Fork from here").disabled).toBe(true)
  })

  step("Copy on {string} is enabled", (text: string) => {
    expect(promptButton(text, "Copy prompt").disabled).toBe(false)
  })

  step(
    "a new Session is open with both {string} and {string}",
    async (first: string, second: string) => {
      await poll(promptTexts).toEqual([first, second])
    }
  )

  step("Clone is disabled", () => {
    const item = menuItem("Clone")
    expect(item.getAttribute("aria-disabled")).toBe("true")
  })

  step("the Rail shows {string}", async (name: string) => {
    await poll(railSessionNames).toContain(name)
  })

  step("Forks shows {string} under Forked from", async (name: string) => {
    const sub = activeSubmenu()
    expect(sub.textContent).toContain("Forked from")
    expect(sub.textContent).toContain(name)
  })

  step("Forks shows {string} under Forked off this", async (name: string) => {
    const sub = activeSubmenu()
    expect(sub.textContent).toContain("Forked off this")
    expect(sub.textContent).toContain(name)
  })

  step(
    "Forks explains that editing, retrying, forking, or cloning keeps the original here",
    () => {
      expect(activeSubmenu().textContent).toMatch(/No forks yet/i)
    }
  )

  step("Rename and Forks are enabled", () => {
    expect(menuItem("Rename").getAttribute("aria-disabled")).not.toBe("true")
    expect(menuItem("Forks").getAttribute("aria-disabled")).not.toBe("true")
  })

  step("a file named {string} is downloaded", (filename: string) => {
    expect(downloaded?.filename).toBe(filename)
  })
}
