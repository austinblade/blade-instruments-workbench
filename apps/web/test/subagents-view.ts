import { userEvent } from "vitest/browser"

/*
 * The Subagents View in the Canvas as a person reads and uses it, for
 * steps/subagents.ts: each Delegation's Subagents, their rows, and Stop
 * all. It finds things by the `data-` attributes the View sets.
 */

const VIEW = "[data-subagents-view]"

/** A Subagent's row, as it reads. */
export type SubagentRow = {
  agent: string
  status: string
  model: string | null
  ran: string | null
  partial: string | null
  report: string | null
}

const read = (row: HTMLElement): SubagentRow => ({
  agent: row.dataset.subagent ?? "",
  status: row.dataset.status ?? "",
  model: row.querySelector("[data-model-name]")?.textContent ?? null,
  ran: row.querySelector("[data-ran]")?.textContent ?? null,
  partial: row.dataset.partial ?? null,
  report: row.querySelector("[data-report]")?.textContent ?? null,
})

export class SubagentsView {
  private get view() {
    return document.querySelector<HTMLElement>(VIEW)
  }

  get shown() {
    return this.view !== null
  }

  /** Each Delegation, the first first, as the agents of its rows. */
  get delegations() {
    return [
      ...(this.view?.querySelectorAll<HTMLElement>("[data-delegation]") ?? []),
    ].map((delegation) =>
      [...delegation.querySelectorAll<HTMLElement>("[data-subagent]")].map(
        (row) => row.dataset.subagent
      )
    )
  }

  /** Every Subagent's row, as it reads. */
  get rows() {
    return [
      ...(this.view?.querySelectorAll<HTMLElement>("[data-subagent]") ?? []),
    ].map(read)
  }

  /** The row of the Subagent `agent`, as it reads. */
  row(agent: string) {
    return this.rows.find((row) => row.agent === agent)
  }

  /** Open the Subagent `agent`'s Session from its row. */
  async open(agent: string) {
    const link = this.view?.querySelector<HTMLElement>(
      `[data-subagent="${CSS.escape(agent)}"] [data-subagent-session]`
    )
    if (!link) throw new Error(`The Subagents View has no row for ${agent}`)
    await userEvent.click(link)
  }

  /** Choose "Stop all" on the Delegation that has one. */
  async stopAll() {
    const button = this.view?.querySelector<HTMLElement>("[data-stop-all]")
    if (!button) throw new Error("The Subagents View offers no Stop all")
    await userEvent.click(button)
  }
}
