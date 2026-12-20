import { userEvent } from "vitest/browser"

/*
 * The Rail as a person reads and uses it, for the WorkbenchDriver
 * (workbench-driver.tsx).
 */
export class RailView {
  /** Open a Session, as a person does: its Project unfolded. */
  async open(sessionId: string) {
    const find = () =>
      document.querySelector<HTMLElement>(
        `[data-rail] [data-session="${CSS.escape(sessionId)}"]`
      )
    const folded = "[data-rail] [data-project] > button[aria-expanded=false]"
    for (const project of document.querySelectorAll<HTMLElement>(folded))
      if (!find()) await userEvent.click(project)
    const row = find()
    if (!row) throw new Error(`The Rail doesn't list the Session ${sessionId}`)
    await userEvent.click(row)
  }

  /** The names of the Projects it lists. */
  get projects() {
    return [
      ...document.querySelectorAll("[data-rail] [data-project-name]"),
    ].map((project) => project.getAttribute("data-project-name"))
  }

  /** The names of the Sessions it lists under the Project `name`. */
  sessionsUnder(name: string) {
    const project = document.querySelector(
      `[data-rail] [data-project-name="${CSS.escape(name)}"]`
    )
    return [...(project?.querySelectorAll("[data-session-name]") ?? [])].map(
      (row) => row.getAttribute("data-session-name")
    )
  }
}
