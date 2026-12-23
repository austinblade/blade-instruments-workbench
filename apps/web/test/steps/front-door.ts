import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for the New Session front door, Project menu and in-workbench
 * folder browser, at the `@web` Seam.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

const frontDoor = () =>
  document.querySelector<HTMLElement>("[data-document=front-door]")

const promptField = () =>
  frontDoor()?.querySelector<HTMLTextAreaElement>("textarea[aria-label=Prompt]")

const projectChip = () =>
  frontDoor()?.querySelector<HTMLButtonElement>("[data-project-chip]")

const projectMenu = () =>
  frontDoor()?.querySelector<HTMLElement>("[data-project-menu]")

export const frontDoorSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("no Sessions", () => {
    // FakeHost starts empty; nothing to open.
  })

  step(
    "a Session {string} in {string} active at {int}",
    (name: string, path: string, activeAt: number) => {
      const id = world().host.namedSession(path, name)
      world().host.setActiveAt(id, activeAt)
      world().sessionId = id
    }
  )

  step(
    "the Host will refuse to open {string} with {string}",
    (path: string, message: string) => {
      world().host.folders.refuseOpen(path, message)
    }
  )

  step(
    "a Session {string} in {string} with the file {string}",
    (name: string, path: string, file: string) => {
      world().host.namedSession(path, name)
      world().host.holds(path, [file])
    }
  )

  step(
    "a Session {string} in {string} with the skill {string}",
    (name: string, path: string, skill: string) => {
      world().host.namedSession(path, name)
      const resolved = path.replace(/^~(?=\/|$)/, world().host.home)
      world().host.skills.projectHas(resolved, skill, `Follow ${skill}`)
    }
  )

  step(
    "a Session {string} in {string} on branch {string}",
    (name: string, path: string, branch: string) => {
      world().host.namedSession(path, name)
      world().host.folders.onBranch(path, branch)
    }
  )

  step(
    "a Session {string} in {string} with no branch",
    (name: string, path: string) => {
      world().host.namedSession(path, name)
      world().host.folders.onBranch(path, null)
    }
  )

  step(
    "the Host's home has folders {string} and {string}",
    (first: string, second: string) => {
      world().host.folders.foldersIn("~", [first, second])
    }
  )

  step(
    "{string} has folders {string} and {string}",
    (path: string, first: string, second: string) => {
      world().host.folders.foldersIn(path, [first, second])
    }
  )

  step("the Host's home has an empty folder {string}", (name: string) => {
    world().host.folders.foldersIn("~", [name])
  })

  step(
    "the Host's home has an unreadable folder {string} with {string}",
    (name: string, message: string) => {
      world().host.folders.foldersIn("~", [name])
      world().host.folders.unreadableFolder(`~/${name}`, message)
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I type {string} in the front door", async (text: string) => {
    await poll(() => promptField()).toBeTruthy()
    await userEvent.click(page.elementLocator(promptField()!))
    await userEvent.keyboard(text)
  })

  step("I replace the front door text with {string}", async (text: string) => {
    const field = promptField()!
    await userEvent.clear(page.elementLocator(field))
    await userEvent.keyboard(text)
  })

  step("I start the Session", async () => {
    const button = frontDoor()!.querySelector<HTMLButtonElement>(
      "button[aria-label=Start]"
    )!
    await userEvent.click(page.elementLocator(button))
  })

  step("I open the Session {string}", async (name: string) => {
    const w = world()
    if (!w.workbench.started) await w.workbench.start(w.client, "/")
    await poll(() =>
      w.client.sessions.find((s) => s.name === name)
    ).toBeTruthy()
    const target = w.client.sessions.find((s) => s.name === name)!
    await w.workbench.rail.open(target.id)
    await poll(() => w.workbench.sessionOpen).toBe(true)
  })

  step("I click New Session in the Rail", async () => {
    const button = document.querySelector<HTMLButtonElement>(
      "aside button[aria-label='New Session'], aside button"
    )
    const buttons = [...document.querySelectorAll<HTMLButtonElement>("button")]
    const newBtn =
      buttons.find((b) => b.textContent?.includes("New Session")) ?? button!
    await userEvent.click(page.elementLocator(newBtn))
    await poll(() => frontDoor()).toBeTruthy()
  })

  step(
    "I start a new Session in {string} from the Rail",
    async (project: string) => {
      await poll(() => world().client.sessions.length).toBeGreaterThan(0)
      await poll(() =>
        document.querySelector<HTMLButtonElement>(
          `button[aria-label="More for ${project}"]`
        )
      ).toBeTruthy()
      const trigger = document.querySelector<HTMLButtonElement>(
        `button[aria-label="More for ${project}"]`
      )!
      await userEvent.hover(page.elementLocator(trigger.parentElement!))
      await userEvent.click(page.elementLocator(trigger))
      await poll(() =>
        [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
          (el) => el.textContent?.includes(`New Session in ${project}`)
        )
      ).toBeTruthy()
      const target = [
        ...document.querySelectorAll<HTMLElement>("[role=menuitem]"),
      ].find((el) => el.textContent?.includes(`New Session in ${project}`))!
      await userEvent.click(page.elementLocator(target))
      await poll(() => frontDoor()).toBeTruthy()
    }
  )

  step("I open the Project menu", async () => {
    await poll(() => projectChip()).toBeTruthy()
    await userEvent.click(page.elementLocator(projectChip()!))
    await poll(() => projectMenu()).toBeTruthy()
  })

  step("I choose the recent Project {string}", async (name: string) => {
    await poll(() => projectChip()).toBeTruthy()
    await userEvent.click(page.elementLocator(projectChip()!))
    await poll(() =>
      projectMenu()?.querySelector<HTMLElement>(
        `[data-recent-project="${name}"]`
      )
    ).toBeTruthy()
    const opt = projectMenu()!.querySelector<HTMLElement>(
      `[data-recent-project="${name}"]`
    )!
    await userEvent.click(page.elementLocator(opt))
    await poll(() => projectMenu()).toBeNull()
  })

  step("I search Projects for {string}", async (query: string) => {
    const input = projectMenu()!.querySelector<HTMLInputElement>(
      "input[aria-label='Search Projects']"
    )!
    await userEvent.fill(page.elementLocator(input), query)
  })

  step("I open Add a Project", async () => {
    await poll(() => projectChip()).toBeTruthy()
    await userEvent.click(page.elementLocator(projectChip()!))
    await poll(() => projectMenu()).toBeTruthy()
    const add = [
      ...projectMenu()!.querySelectorAll<HTMLButtonElement>("button"),
    ].find((b) => b.textContent?.includes("Add a Project…"))!
    await userEvent.click(page.elementLocator(add))
    await poll(() =>
      projectMenu()?.querySelector("[data-folder-browser]")
    ).toBeTruthy()
  })

  step("I enter the folder {string}", async (name: string) => {
    await poll(() =>
      projectMenu()?.querySelector<HTMLElement>(`[data-folder="${name}"]`)
    ).toBeTruthy()
    const row = projectMenu()!.querySelector<HTMLElement>(
      `[data-folder="${name}"]`
    )!
    await userEvent.click(page.elementLocator(row))
  })

  step("I filter folders for {string}", async (query: string) => {
    const input = projectMenu()!.querySelector<HTMLInputElement>(
      "input[aria-label='Filter folders']"
    )!
    await userEvent.fill(page.elementLocator(input), query)
  })

  step("I use this folder", async () => {
    const btn = [
      ...projectMenu()!.querySelectorAll<HTMLButtonElement>("button"),
    ].find((b) => b.textContent?.includes("Use this folder"))!
    await poll(() => btn.disabled).toBe(false)
    await userEvent.click(page.elementLocator(btn))
    await poll(() => projectMenu()).toBeNull()
  })

  step("I go up a folder", async () => {
    const up = projectMenu()!.querySelector<HTMLButtonElement>(
      "button[aria-label='Up a folder']"
    )!
    await userEvent.click(page.elementLocator(up))
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the Host opens a Session in {string} with {string}",
    async (path: string, text: string) => {
      const expected = path.replace(/^~(?=\/|$)/, world().host.home)
      await poll(() => world().host.openedWith).toContainEqual(
        expect.objectContaining({ project: expected, text })
      )
    }
  )

  step("the Workbench opens that Session", async () => {
    await poll(() => world().workbench.sessionOpen).toBe(true)
  })

  step("the front door still reads {string}", async (text: string) => {
    await poll(() => promptField()?.value).toBe(text)
  })

  step("the front door shows {string}", async (text: string) => {
    await poll(() => frontDoor()?.textContent ?? "").toContain(text)
  })

  step("the front door's Project is {string}", async (name: string) => {
    await poll(() => projectChip()?.textContent?.trim()).toBe(name)
  })

  step("the front door asks to choose a Project", async () => {
    await poll(() => projectChip()?.textContent?.trim()).toBe(
      "Choose a Project"
    )
    expect(frontDoor()?.textContent).toContain(
      "Start needs a Project: add one."
    )
    // Said once: the chip names it, and the line doesn't again.
    expect(frontDoor()?.textContent?.split("Choose a Project")).toHaveLength(2)
  })

  step("Start is disabled", () => {
    const button = frontDoor()!.querySelector<HTMLButtonElement>(
      "button[aria-label=Start]"
    )!
    expect(button.disabled).toBe(true)
  })

  step("the files list offers {string}", async (file: string) => {
    await poll(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "#composer-files [role=option]"
        ),
      ].map((el) => el.dataset.path)
    ).toContain(file)
  })

  step("the Skills list offers {string}", async (skill: string) => {
    await poll(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "#composer-skills [role=option]"
        ),
      ].map((el) => el.dataset.skill)
    ).toContain(skill)
  })

  step("the front door shows the branch {string}", async (branch: string) => {
    await poll(
      () =>
        frontDoor()?.querySelector<HTMLElement>("[data-project-branch]")
          ?.dataset.projectBranch
    ).toBe(branch)
  })

  step("the front door shows no branch", async () => {
    await poll(() =>
      frontDoor()?.querySelector("[data-project-branch]")
    ).toBeNull()
  })

  step(
    "the Project menu lists {string} then {string}",
    async (first: string, second: string) => {
      await poll(() =>
        [
          ...(projectMenu()?.querySelectorAll<HTMLElement>(
            "[data-recent-project]"
          ) ?? []),
        ].map((el) => el.dataset.recentProject)
      ).toEqual([first, second])
    }
  )

  step("the Project menu offers no Projects", async () => {
    await poll(
      () => projectMenu()?.querySelectorAll("[data-recent-project]").length
    ).toBe(0)
  })

  step("the folder browser lists only {string}", async (name: string) => {
    await poll(() =>
      [
        ...(projectMenu()?.querySelectorAll<HTMLElement>("[data-folder]") ??
          []),
      ].map((el) => el.dataset.folder)
    ).toEqual([name])
  })

  step("the folder browser lists {string}", async (name: string) => {
    await poll(() =>
      [
        ...(projectMenu()?.querySelectorAll<HTMLElement>("[data-folder]") ??
          []),
      ].map((el) => el.dataset.folder)
    ).toContain(name)
  })

  step("the folder browser says {string}", async (text: string) => {
    await poll(() => projectMenu()?.textContent ?? "").toContain(text)
  })

  step("Use this folder is disabled", async () => {
    await poll(() => {
      const btn = [
        ...(projectMenu()?.querySelectorAll<HTMLButtonElement>("button") ?? []),
      ].find((b) => b.textContent?.includes("Use this folder"))
      return btn?.disabled
    }).toBe(true)
  })
}
