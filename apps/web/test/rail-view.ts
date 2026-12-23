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
/**
 * Click what `find` finds, finding it again if it changed first: a row is
 * found again by its name, which says its Status, so a Run settling
 * between finding and clicking leaves a locator matching nothing.
 */
async function clickFresh(find: () => Element) {
  for (let tries = 1; ; tries++) {
    try {
      return await at(find()).click({ timeout: 2000 })
    } catch (error) {
      if (tries === 5) throw error
    }
  }
}

/** What its menus offer: they open over the page, outside the Rail. */
const menuItems = () => [
  ...document.querySelectorAll<HTMLElement>("[role=menuitem]"),
]

export class RailView {
  /** Where its Workbench is: the page, or one window of several. */
  private readonly within: () => ParentNode

  constructor(within: () => ParentNode = () => document) {
    this.within = within
  }

  /** The one element `selector` finds, or a failure that says what's missing. */
  private only<T extends Element = HTMLElement>(
    selector: string,
    what: string
  ) {
    const found = this.within().querySelector<T & Element>(selector)
    if (!found) throw new Error(`The Rail has no ${what}`)
    return found as T
  }

  /** Open a Session, as a person does: its Project unfolded. */
  async open(sessionId: string) {
    await this.unfold()
    await clickFresh(() =>
      this.only(
        `${RAIL} [data-project] [data-session="${CSS.escape(sessionId)}"]`,
        `Session ${sessionId}`
      )
    )
  }

  /** Choose the Subagents under the Session named `name`'s row. */
  async openSubagents(name: string) {
    await this.unfold()
    await clickFresh(() =>
      this.only(
        `${RAIL} [data-project] [data-session-row="${CSS.escape(name)}"] [data-subagents]`,
        `the Subagents of ${name}`
      )
    )
  }

  /** Unfold every folded Project, as a person looking for a Session does. */
  async unfold() {
    const folded = `${RAIL} [data-project] [data-fold][aria-expanded=false]`
    for (const project of this.within().querySelectorAll<HTMLElement>(folded))
      await click(project)
  }

  /** The names of the Projects it lists. */
  get projects() {
    return [
      ...this.within().querySelectorAll(`${RAIL} [data-project-name]`),
    ].map((project) => project.getAttribute("data-project-name"))
  }

  /** A Project as it reads: folded or not, and the count it shows. */
  project(name: string) {
    const project = this.only(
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
    const project = this.within().querySelector(
      `${RAIL} [data-project-name="${CSS.escape(name)}"]`
    )
    return names(project)
  }

  /**
   * What the Project `name` lists, in order: each of its own Sessions by
   * name, and each Worktree as its branch and the Sessions it holds.
   */
  outline(name: string) {
    const list = this.within().querySelector(
      `${RAIL} [data-project-name="${CSS.escape(name)}"] > ul`
    )
    return [...(list?.children ?? [])].map((item) =>
      item.hasAttribute("data-worktree")
        ? {
            branch: item.getAttribute("data-worktree"),
            sessions: names(item),
          }
        : item
            .querySelector("[data-session-name]")
            ?.getAttribute("data-session-name")
    )
  }

  /** The names of the Sessions it lists under Pinned. */
  get pinned() {
    return names(this.within().querySelector(`${RAIL} [data-pinned]`))
  }

  /** The names of every Session it lists, anywhere. */
  get everySession() {
    return names(this.within().querySelector(RAIL))
  }

  /** A Session's Status, as its row under its Project shows it. */
  statusOf(sessionId: string) {
    return this.within()
      .querySelector(
        `${RAIL} [data-project] [data-session="${CSS.escape(sessionId)}"]`
      )
      ?.closest("[data-session-row]")
      ?.getAttribute("data-status")
  }

  /** What the Session `name`'s row says of its Subagents: "2 Subagents". */
  subagentsOf(name: string) {
    return (
      this.within()
        .querySelector(
          `${RAIL} [data-project] [data-session-row="${CSS.escape(name)}"] [data-subagent-count]`
        )
        ?.textContent?.trim() ?? null
    )
  }

  /** Whether the Rail has a row of its own for the Session `sessionId`. */
  lists(sessionId: string) {
    return (
      this.within().querySelector(
        `${RAIL} [data-session="${CSS.escape(sessionId)}"]`
      ) !== null
    )
  }

  /** Whether the Session `name`, under its Project, shows it is unread. */
  unread(name: string) {
    const row = this.within().querySelector(
      `${RAIL} [data-project] [data-session-row="${CSS.escape(name)}"]`
    )
    if (!row) throw new Error(`The Rail has no Session ${name}`)
    return row.hasAttribute("data-unread")
  }

  /** Whether the Project `name`'s row shows it holds something unread. */
  holdsUnread(name: string) {
    const project = this.only(
      `${RAIL} [data-project-name="${CSS.escape(name)}"]`,
      `Project ${name}`
    )
    return project.querySelector("[data-fold] [data-unread]") !== null
  }

  /** The row of the Session `name` under its Project, unfolding them. */
  async row(name: string) {
    await this.unfold()
    return this.only(
      `${RAIL} [data-project] [data-session-row="${CSS.escape(name)}"]`,
      `Session ${name}`
    )
  }

  async pin(name: string) {
    await hover(await this.row(name))
    await click(
      this.only(
        `${RAIL} [data-project] [data-session-row="${CSS.escape(name)}"] [data-pin]`,
        `pin for ${name}`
      )
    )
  }

  /** Open a Session's menu from its ⋯ button: what it offers. */
  async menu(name: string) {
    await hover(await this.row(name))
    await click(
      this.only(
        `${RAIL} [data-project] [data-session-row="${CSS.escape(name)}"] [data-more]`,
        `menu for ${name}`
      )
    )
    return menuItems().map((item) => item.textContent?.trim())
  }

  /** Choose `item` from the Session `name`'s menu. */
  async choose(name: string, item: string) {
    await this.menu(name)
    const choice = menuItems().find(
      (element) => element.textContent?.trim() === item
    )
    if (!choice) throw new Error(`${name}'s menu offers no ${item}`)
    await click(choice)
  }

  /** Rename a Session in place: type `text`, then press `key`. */
  async rename(name: string, text: string, key: "{Enter}" | "{Escape}") {
    await this.choose(name, "Rename")
    const field = this.only<HTMLInputElement>(
      `${RAIL} input[aria-label="Session name"]`,
      "field to rename in"
    )
    await userEvent.clear(field)
    await userEvent.type(field, `${text}${key}`)
  }

  /** Filter the Sessions for `text`. */
  async filter(text: string) {
    const field = this.within().querySelector<HTMLInputElement>(
      `${RAIL} input[aria-label="Filter text"]`
    )
    if (!field)
      await click(
        this.only(
          `${RAIL} button[aria-label="Filter Sessions"]`,
          "filter button"
        )
      )
    await userEvent.type(
      this.only(`${RAIL} input[aria-label="Filter text"]`, "filter"),
      text
    )
  }

  /** Open the shelf of archived Sessions, named as it reads: "1 archived". */
  async openShelf(label: string) {
    const shelf = this.only(`${RAIL} [data-shelf]`, "archived Sessions")
    if (shelf.textContent?.trim() !== label)
      throw new Error(`The shelf reads ${shelf.textContent}, not ${label}`)
    await click(shelf)
  }

  /** Restore an archived Session from the shelf, through its menu. */
  async restore(name: string) {
    const archived = `${RAIL} [data-shelf-sessions] [data-session-row="${CSS.escape(name)}"]`
    await hover(this.only(archived, `archived ${name}`))
    await click(
      this.only(
        `${RAIL} [data-shelf-sessions] [data-session-row="${CSS.escape(name)}"] [data-more]`,
        `menu for archived ${name}`
      )
    )
    const restore = menuItems().find(
      (element) => element.textContent?.trim() === "Restore"
    )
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
