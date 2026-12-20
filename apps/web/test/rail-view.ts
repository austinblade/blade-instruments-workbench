import { page, userEvent } from "vitest/browser"

/*
 * The Rail as a person reads and uses it, for the WorkbenchDriver
 * (workbench-driver.tsx): its Pinned Sessions, its Projects and their
 * Sessions, each Session's menu, renaming in place, and the filter.
 */

const RAIL = "[data-rail]"

/** This element, as Vitest finds it again: by test id, if it has one. */
const at = (element: Element) => page.elementLocator(element)
const click = (element: Element) => at(element).click()
const hover = (element: Element) => at(element).hover()

/** The one element `selector` finds, or a failure that says what's missing. */
function only<T extends Element = HTMLElement>(selector: string, what: string) {
  const found = document.querySelector<T & Element>(selector)
  if (!found) throw new Error(`The Rail has no ${what}`)
  return found as T
}

export class RailView {
  /** Open a Session, as a person does: its Project unfolded. */
  async open(sessionId: string) {
    await this.unfold()
    const row = only(
      `${RAIL} [data-project] [data-session="${CSS.escape(sessionId)}"]`,
      `Session ${sessionId}`
    )
    await click(row)
  }

  /** Unfold every folded Project, as a person looking for a Session does. */
  async unfold() {
    const folded = `${RAIL} [data-project] [data-fold][aria-expanded=false]`
    for (const project of document.querySelectorAll<HTMLElement>(folded))
      await click(project)
  }

  /** The names of the Projects it lists. */
  get projects() {
    return [...document.querySelectorAll(`${RAIL} [data-project-name]`)].map(
      (project) => project.getAttribute("data-project-name")
    )
  }

  /** A Project as it reads: folded or not, and the count it shows. */
  project(name: string) {
    const project = only(
      `${RAIL} [data-project-name="${CSS.escape(name)}"]`,
      `Project ${name}`
    )
    const header = project.querySelector("[data-fold]")
    return {
      folded: header?.getAttribute("aria-expanded") === "false",
      count: project.querySelector("[data-count]")?.textContent ?? null,
    }
  }

  /** The names of the Sessions it lists under the Project `name`. */
  sessionsUnder(name: string) {
    const project = document.querySelector(
      `${RAIL} [data-project-name="${CSS.escape(name)}"]`
    )
    return names(project)
  }

  /** The names of the Sessions it lists under Pinned. */
  get pinned() {
    return names(document.querySelector(`${RAIL} [data-pinned]`))
  }

  /** The names of every Session it lists, anywhere. */
  get everySession() {
    return names(document.querySelector(RAIL))
  }

  /** A Session's Status, as its row under its Project shows it. */
  statusOf(sessionId: string) {
    return document
      .querySelector(
        `${RAIL} [data-project] [data-session="${CSS.escape(sessionId)}"]`
      )
      ?.closest("[data-session-row]")
      ?.getAttribute("data-status")
  }

  /** The row of the Session `name` under its Project, unfolding them. */
  async row(name: string) {
    await this.unfold()
    return only(
      `${RAIL} [data-project] [data-session-row="${CSS.escape(name)}"]`,
      `Session ${name}`
    )
  }

  async pin(name: string) {
    await hover(await this.row(name))
    await click(
      only(
        `${RAIL} [data-project] [data-session-row="${CSS.escape(name)}"] [data-pin]`,
        `pin for ${name}`
      )
    )
  }

  /** Open a Session's menu from its ⋯ button: what it offers. */
  async menu(name: string) {
    await hover(await this.row(name))
    await click(
      only(
        `${RAIL} [data-project] [data-session-row="${CSS.escape(name)}"] [data-more]`,
        `menu for ${name}`
      )
    )
    return [...document.querySelectorAll("[role=menuitem]")].map((item) =>
      item.textContent?.trim()
    )
  }

  /** Choose `item` from the Session `name`'s menu. */
  async choose(name: string, item: string) {
    await this.menu(name)
    const choice = [
      ...document.querySelectorAll<HTMLElement>("[role=menuitem]"),
    ].find((element) => element.textContent?.trim() === item)
    if (!choice) throw new Error(`${name}'s menu offers no ${item}`)
    await click(choice)
  }

  /** Rename a Session in place: type `text`, then press `key`. */
  async rename(name: string, text: string, key: "{Enter}" | "{Escape}") {
    await this.choose(name, "Rename")
    const field = only<HTMLInputElement>(
      `${RAIL} input[aria-label="Session name"]`,
      "field to rename in"
    )
    await userEvent.clear(field)
    await userEvent.type(field, `${text}${key}`)
  }

  /** Filter the Sessions for `text`. */
  async filter(text: string) {
    const field = document.querySelector<HTMLInputElement>(
      `${RAIL} input[aria-label="Filter Sessions"]`
    )
    if (!field)
      await click(
        only(`${RAIL} button[aria-label="Sort and filter"]`, "filter button")
      )
    await userEvent.type(
      only(`${RAIL} input[aria-label="Filter Sessions"]`, "filter"),
      text
    )
  }

  /** Open the shelf of archived Sessions, named as it reads: "1 archived". */
  async openShelf(label: string) {
    const shelf = only(`${RAIL} [data-shelf]`, "archived Sessions")
    if (shelf.textContent?.trim() !== label)
      throw new Error(`The shelf reads ${shelf.textContent}, not ${label}`)
    await click(shelf)
  }

  /** Restore an archived Session from the shelf, through its menu. */
  async restore(name: string) {
    const archived = `${RAIL} [data-shelf-sessions] [data-session-row="${CSS.escape(name)}"]`
    await hover(only(archived, `archived ${name}`))
    await click(
      only(
        `${RAIL} [data-shelf-sessions] [data-session-row="${CSS.escape(name)}"] [data-more]`,
        `menu for archived ${name}`
      )
    )
    const restore = [
      ...document.querySelectorAll<HTMLElement>("[role=menuitem]"),
    ].find((element) => element.textContent?.trim() === "Restore")
    if (!restore) throw new Error(`${name}'s menu offers no Restore`)
    await click(restore)
  }
}

/** The names of the Sessions listed within `within`. */
function names(within: Element | null) {
  return [...(within?.querySelectorAll("[data-session-name]") ?? [])].map(
    (row) => row.getAttribute("data-session-name")
  )
}
