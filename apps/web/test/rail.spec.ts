import { afterEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"

import { endWorld, world } from "./world"

/*
 * Deleting from the Rail, under the-rail.feature's Rules "Deleting asks
 * first" and "A Project's menu archives or deletes all its Sessions": the
 * question stays while it is asked, and says what it counts.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })
const dialog = () => document.querySelector<HTMLElement>("[data-delete]")

afterEach(async () => {
  await page.viewport(1280, 800)
  await endWorld()
})

test("the delete question stays open when the window narrows past the docked Rail", async () => {
  const { host, client, workbench } = world()
  const id = host.namedSession("~/dev/tally", "fix the importer")
  await workbench.start(client, `/sessions/${id}`)
  await poll(() => workbench.sessionOpen).toBe(true)
  await workbench.rail.choose("fix the importer", "Delete…")
  await poll(() => dialog()).not.toBeNull()

  await page.viewport(700, 800)
  await new Promise((done) => setTimeout(done, 200))

  expect(dialog()?.textContent).toContain("fix the importer")
})

test("a Project's delete question counts its archived Sessions as archived", async () => {
  const { host, client, workbench } = world()
  host.namedSession("~/dev/tally", "fix the importer")
  host.namedSession("~/dev/tally", "csv export")
  host.archive(host.namedSession("~/dev/tally", "old benchmark"))
  await workbench.start(client, "/")
  await poll(() => workbench.rail.project("tally").count).toBe("2")

  const more = document.querySelector('button[aria-label="More for tally"]')!
  await userEvent.hover(page.elementLocator(more.parentElement!))
  await userEvent.click(page.elementLocator(more))
  await poll(() =>
    [...document.querySelectorAll("[role=menuitem]")].find(
      (item) => item.textContent === "Delete its Sessions…"
    )
  ).toBeTruthy()
  await userEvent.click(
    page.elementLocator(
      [...document.querySelectorAll("[role=menuitem]")].find(
        (item) => item.textContent === "Delete its Sessions…"
      )!
    )
  )

  await poll(() => dialog()?.textContent).toContain(
    "All 3 Sessions in tally, 1 of them archived,"
  )
})

test("a filter that matches nothing says so", async () => {
  const { host, client, workbench } = world()
  host.namedSession("~/dev/tally", "fix the importer")
  await workbench.start(client, "/")
  await workbench.rail.filter("zzzz")

  await poll(
    () => document.querySelector("[data-rail-empty]")?.textContent
  ).toBe("No Sessions match “zzzz”.")
})

test("a Session's link says its Status in words, not only by its mark", async () => {
  const { host, client, workbench } = world()
  host.workingSession("~/dev/tally", "csv delimiter edge cases")
  await workbench.start(client, "/")
  await workbench.rail.unfold()

  await expect
    .element(
      page.getByRole("link", {
        // The status is a block of its own, so a space comes before its comma.
        name: /^csv delimiter edge cases ?, working$/,
      })
    )
    .toBeVisible()
})
