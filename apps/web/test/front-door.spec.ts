import { afterEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"

import { endWorld, world } from "./world"

/*
 * The front door's tray, under start-a-session.feature's and
 * review-and-finish-changes.feature's Rules: what Start does with the
 * Project chosen last, however quickly a person presses it.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })
const click = (element: Element) =>
  userEvent.click(page.elementLocator(element))
const frontDoor = () =>
  document.querySelector<HTMLElement>("[data-document=front-door]")

afterEach(endWorld)

test("a plain folder chosen after a git Project starts in that folder, with no Worktree", async () => {
  const { host, client, workbench } = world()
  host.namedSession("~/dev/scratch", "jot notes")
  host.folders.onBranch("~/dev/tally", "main")
  host.sourceControl.setRepo("~/dev/tally", { branch: "main" })
  const tally = host.namedSession("~/dev/tally", "fix the importer")
  host.setActiveAt(tally, 10)
  // The plain folder's branches arrive only when the test lets them.
  let release = () => {}
  const held = new Promise<void>((done) => (release = done))
  const run = host.sourceControl.run.bind(host.sourceControl)
  host.sourceControl.run = (command) =>
    command.type === "list_branches" && command.project.endsWith("scratch")
      ? held.then(() => run(command))
      : run(command)

  await workbench.start(client, "/")
  await poll(() => document.querySelector("[data-tree-mode]")).not.toBeNull()
  await userEvent.fill(
    page.elementLocator(frontDoor()!.querySelector("textarea")!),
    "Tidy up"
  )
  await click(frontDoor()!.querySelector("[data-project-chip]")!)
  await poll(() =>
    document.querySelector('[data-recent-project="scratch"]')
  ).not.toBeNull()
  await click(document.querySelector('[data-recent-project="scratch"]')!)
  // Start, before the Host has said whether the folder is a repository.
  await click(frontDoor()!.querySelector("textarea")!)
  await userEvent.keyboard("{Enter}")
  release()
  await poll(
    () =>
      host.openedWith.length > 0 ||
      !frontDoor()?.querySelector("[data-tree-mode]")
  ).toBe(true)
  expect(host.sourceControl.createdWorktrees).toEqual([])

  await click(frontDoor()!.querySelector("button[aria-label=Start]")!)
  await poll(() => host.openedWith.map((o) => o.project)).toEqual([
    `${host.home}/dev/scratch`,
  ])
  expect(host.sourceControl.createdWorktrees).toEqual([])
})
