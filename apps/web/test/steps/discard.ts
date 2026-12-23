import type { ChangedFile } from "@workbench/host-api"
import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"
import { openCanvasTab } from "./source-control"

/*
 * Steps for Discarding in the Changes View at the `@web` Seam: the
 * question it asks first, its Don't ask again, and Ask before discarding
 * in General, kept by this Workbench like Appearance.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })
const REPO = "~/dev/tally"
const ASK_KEY = "workbench:ask-discard"

const clickEl = (el: Element) => userEvent.click(page.elementLocator(el))

const unstaged = (path: string, status: ChangedFile["status"] = "modified") =>
  ({ path, status, staged: false }) satisfies ChangedFile

/** A Session open in a git repository with `files` unstaged. */
async function sessionWith(files: ChangedFile[]) {
  const { host, client, workbench } = world()
  host.folders.onBranch(REPO, "wb/calm-cedar")
  host.sourceControl.setRepo(REPO, {
    branch: "wb/calm-cedar",
    worktree: true,
    unstaged: files,
  })
  const id = host.openSession(REPO)
  await workbench.start(client, `/sessions/${id}`)
  await poll(() => workbench.sessionOpen).toBe(true)
}

const dialog = () => document.querySelector<HTMLElement>("[data-discard]")

async function chooseDiscard(file: string) {
  const sel = `button[aria-label="Discard ${file}"]`
  await poll(() => document.querySelector(sel)).not.toBeNull()
  await clickEl(document.querySelector(sel)!)
}

async function confirm() {
  await poll(() => dialog()).not.toBeNull()
  await clickEl(dialog()!.querySelector("[data-discard-confirm]")!)
  await poll(() => dialog()).toBeNull()
}

/** The Workbench open at General in Settings. */
async function atGeneral() {
  const { workbench, client } = world()
  if (!workbench.started) {
    await workbench.start(client, "/")
    await poll(() => workbench.documentReady).toBe(true)
  }
  if (!workbench.settingsSection) await workbench.openSettingsFromRail()
  await poll(() => workbench.settingsSection).toBe("general")
}

const askSwitch = () =>
  world().workbench.settings.switchNamed("Ask before discarding")

export const discardSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("a Session in a git repository with unstaged {string}", (file: string) =>
    sessionWith([unstaged(file)])
  )

  step(
    "a Session in a git repository with untracked {string}",
    (file: string) => sessionWith([unstaged(file, "untracked")])
  )

  step("a Session in a git repository with {int} unstaged files", (n: number) =>
    sessionWith(
      Array.from({ length: n }, (_, i) =>
        i === n - 1
          ? unstaged("notes.txt", "untracked")
          : unstaged(`src/${i}.ts`)
      )
    )
  )

  step(
    "a Session in a git repository with unstaged {string} and {string}",
    (first: string, second: string) =>
      sessionWith([unstaged(first), unstaged(second)])
  )

  // Turned off before this Workbench opens, on a Session it will open.
  step("I have turned off Ask before discarding", () => {
    window.localStorage.setItem(ASK_KEY, "off")
    const { host } = world()
    host.folders.onBranch(REPO, "wb/calm-cedar")
    host.sourceControl.setRepo(REPO, {
      branch: "wb/calm-cedar",
      worktree: true,
      unstaged: [unstaged("src/parse.ts")],
    })
    world().sessionId = host.openSession(REPO)
  })

  // ---- When ----------------------------------------------------------------

  step("I discard {string}", async (file: string) => {
    await chooseDiscard(file)
    await confirm()
  })

  step("I choose Discard on {string}", chooseDiscard)

  step("I choose Discard all", async () => {
    const all = () =>
      [...document.querySelectorAll("[data-changes-view] button")].find(
        (b) => b.textContent?.trim() === "Discard all"
      )
    await poll(all).not.toBeUndefined()
    await clickEl(all()!)
  })

  step("I cancel", async () => {
    await poll(() => dialog()).not.toBeNull()
    const cancel = [...dialog()!.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Cancel"
    )!
    await clickEl(cancel)
    await poll(() => dialog()).toBeNull()
  })

  step("I confirm the discard", confirm)

  step(
    "I discard {string} with Don't ask again ticked",
    async (file: string) => {
      await chooseDiscard(file)
      await poll(() => dialog()).not.toBeNull()
      await clickEl(dialog()!.querySelector("[data-dont-ask]")!)
      await confirm()
      await poll(
        () => document.querySelector(`[data-changed-file="${file}"]`) === null
      ).toBe(true)
    }
  )

  step("I turn on Ask before discarding in Settings", async () => {
    const { workbench, client, sessionId } = world()
    await workbench.start(client, `/sessions/${sessionId}`)
    await poll(() => workbench.sessionOpen).toBe(true)
    await atGeneral()
    await poll(askSwitch).not.toBeNull()
    await clickEl(askSwitch()!)
    await poll(() => askSwitch()?.getAttribute("aria-checked")).toBe("true")
    await userEvent.keyboard("{Escape}")
    await poll(() => workbench.settingsSection).toBeUndefined()
  })

  step("I choose Discard on a file in the Changes View", async () => {
    await openCanvasTab("Changes")
    await chooseDiscard("src/parse.ts")
  })

  step("I reload the Workbench", async () => {
    const { workbench, client } = world()
    if (!workbench.started) await workbench.start(client, "/")
    await workbench.reload(client)
    await poll(() => workbench.documentReady).toBe(true)
  })

  // ---- Then ----------------------------------------------------------------

  step("a dialog asks {string}", async (question: string) => {
    await poll(
      () => dialog()?.querySelector("[data-slot=dialog-title]")?.textContent
    ).toBe(question)
  })

  step("a dialog asks before it's lost", async () => {
    await poll(() => dialog()).not.toBeNull()
  })

  step("{string} is still under Unstaged", async (file: string) => {
    await poll(() =>
      Boolean(
        document.querySelector(
          `section[aria-label="Unstaged"] [data-changed-file="${file}"]`
        )
      )
    ).toBe(true)
    expect(world().host.sourceControl.getRepo(REPO)?.unstaged).toContainEqual(
      expect.objectContaining({ path: file })
    )
  })

  step(
    "{string} is gone from the Changes View without a dialog",
    async (file: string) => {
      expect(dialog()).toBeNull()
      await poll(
        () => document.querySelector(`[data-changed-file="${file}"]`) === null
      ).toBe(true)
      expect(dialog()).toBeNull()
    }
  )

  step("Settings shows Ask before discarding off", async () => {
    await atGeneral()
    await poll(() => askSwitch()?.getAttribute("aria-checked")).toBe("false")
  })
}
