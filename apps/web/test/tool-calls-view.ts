import { page, userEvent } from "vitest/browser"

/*
 * The Agent's Tool Calls in the Transcript, as a person reads them, for the
 * WorkbenchDriver (workbench-driver.tsx): each one's line and what it
 * shows, its diff row by row, and the Runs they fold into.
 */

/** A diff's row as it reads: its sign, the line's number, and its text. */
export type DiffRow = { sign: string; line: number; text: string }

export class ToolCallsView {
  private readonly session: () => HTMLElement | null

  constructor(session: () => HTMLElement | null) {
    this.session = session
  }

  private all<E extends Element = HTMLElement>(selector: string) {
    return [...(this.session()?.querySelectorAll<E>(selector) ?? [])] as E[]
  }

  /** The last Tool Call on `target`, anywhere in the Transcript. */
  private find(target: string) {
    return this.all("[data-item=tool-call]")
      .filter((call) => targetOf(call) === target)
      .at(-1)
  }

  /** A Tool Call as it reads: whether it is open, what its line and body say. */
  read(target: string) {
    const call = this.find(target)
    if (!call) return undefined
    const body = call.querySelector<HTMLElement>("[data-tool-body]")
    return {
      open: call.dataset.open === "true",
      state: call.dataset.state,
      line: call.querySelector(":scope > div")?.textContent ?? "",
      stat: call.querySelector("[data-stat]")?.textContent ?? "",
      text: body?.textContent ?? "",
      hasDiff: !!body?.querySelector("[data-diff]"),
      code: body?.querySelector<HTMLElement>("pre[data-language]")?.dataset,
    }
  }

  /** Whether the newest line of its output is in view, in its box. */
  showsNewest(target: string, line: string) {
    const output =
      this.find(target)?.querySelector<HTMLElement>("[data-output]")
    if (!output?.textContent?.endsWith(line)) return false
    return output.scrollTop + output.clientHeight >= output.scrollHeight - 1
  }

  /** Its diff, row by row, in order. */
  diff(target: string): DiffRow[] {
    const rows = this.find(target)?.querySelectorAll("[data-diff] [data-line]")
    return [...(rows ?? [])].map((code) => {
      const numbers = [...(code.previousElementSibling?.children ?? [])].map(
        (cell) => cell.textContent ?? ""
      )
      const sign = numbers.pop() ?? ""
      return {
        sign,
        line: Number(numbers.find((n) => n !== "")),
        text: code.textContent ?? "",
      }
    })
  }

  async open(target: string) {
    const head =
      this.find(target)?.querySelector<HTMLElement>("[data-tool-head]")
    if (!head) throw new Error(`No Tool Call on "${target}"`)
    await userEvent.click(page.elementLocator(head))
  }

  async copy(target: string) {
    const copy = this.find(target)?.querySelector<HTMLElement>("[data-copy]")
    if (!copy) throw new Error(`The Tool Call on "${target}" has no Copy`)
    await userEvent.click(page.elementLocator(copy))
  }

  // ---- Runs -----------------------------------------------------------------

  /**
   * What the Transcript shows, in order, at its top level: a Run by its
   * caption and whether it is open, a Tool Call as "read src/csv.ts", and
   * anything else by its kind.
   */
  get shown() {
    return this.all(
      "[aria-label=Conversation] > [data-slot=message-scroller-item] > [data-item]"
    ).map((item) => {
      if (item.dataset.item === "tool-run")
        return { run: captionOf(item), open: isOpen(item) }
      if (item.dataset.item === "tool-call")
        return `${nameOf(item)} ${targetOf(item)}`
      return item.dataset.item
    })
  }

  private findRun(caption: string) {
    return this.all("[data-item=tool-run]").find(
      (run) => captionOf(run) === caption
    )
  }

  /** The Run that says `caption`, if there is one: whether it is open. */
  run(caption: string) {
    const run = this.findRun(caption)
    return run && { open: isOpen(run) }
  }

  hasRun(caption: string) {
    return !!this.findRun(caption)
  }

  async openRun(caption: string) {
    const trigger = this.findRun(caption)?.querySelector<HTMLElement>(
      "[data-slot=collapsible-trigger]"
    )
    if (!trigger) throw new Error(`No Run says "${caption}"`)
    await userEvent.click(page.elementLocator(trigger))
  }

  /** What an open Run lists: each Tool Call's target. */
  listed(caption: string) {
    return [
      ...(this.findRun(caption)?.querySelectorAll(
        "[data-run-steps] [data-item=tool-call]"
      ) ?? []),
    ].map((call) => targetOf(call as HTMLElement))
  }

  /** The Tool Calls going under a Run, as "pnpm test": state. */
  going(caption: string) {
    return [
      ...(this.findRun(caption)?.querySelectorAll<HTMLElement>(
        "[data-run-going] [data-item=tool-call]"
      ) ?? []),
    ].map((call) => ({ target: targetOf(call), state: call.dataset.state }))
  }
}

const targetOf = (call: HTMLElement) =>
  call.querySelector("[data-tool-target]")?.textContent ?? ""
const nameOf = (call: HTMLElement) =>
  call.querySelector("[data-tool-name]")?.textContent ?? ""
const isOpen = (run: HTMLElement) =>
  run.querySelector("[data-slot=collapsible]")?.getAttribute("data-state") ===
  "open"
const captionOf = (run: HTMLElement) =>
  run.querySelector("[data-run-caption]")?.textContent ?? ""
