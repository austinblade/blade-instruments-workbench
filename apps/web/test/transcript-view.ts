import { userEvent } from "vitest/browser"

/*
 * The Transcript, as a person reads it, for the WorkbenchDriver
 * (workbench-driver.tsx): the Agent's last Message, its code blocks and
 * thinking, the Copy buttons, and where it is scrolled.
 */
export class TranscriptView {
  private readonly session: () => HTMLElement | null

  constructor(session: () => HTMLElement | null) {
    this.session = session
  }

  private all<E extends Element = HTMLElement>(selector: string) {
    return [...(this.session()?.querySelectorAll<E>(selector) ?? [])] as E[]
  }

  /** The Agent's last Message. */
  private get message() {
    return this.all("[data-item=message]").at(-1)
  }

  /** What the last Message reads, as markdown draws it. */
  get messageText() {
    return this.message?.querySelector("[data-markdown]")?.textContent ?? ""
  }

  /** The headings in the last Message. */
  get headings() {
    return [...(this.message?.querySelectorAll("h1,h2,h3,h4,h5,h6") ?? [])].map(
      (h) => h.textContent
    )
  }

  /** How many items each list in the last Message has. */
  get lists() {
    return [...(this.message?.querySelectorAll("ul,ol") ?? [])].map(
      (list) => list.querySelectorAll(":scope > li").length
    )
  }

  /** The rows of the tables in the last Message, cell by cell. */
  get tableRows() {
    return [...(this.message?.querySelectorAll("tbody tr") ?? [])].map((row) =>
      [...row.querySelectorAll("td")].map((cell) => cell.textContent)
    )
  }

  /** How many images the last Message shows. */
  get images() {
    return this.message?.querySelectorAll("img").length ?? 0
  }

  /** What the last Compaction's mark reads; undefined if there is none. */
  get compaction() {
    return this.all("[data-item=compaction]").at(-1)?.textContent?.trim()
  }

  /**
   * Whether the last Compaction's mark stands after the Tool Call on
   * `before` and ahead of the one on `after`.
   */
  compactionBetween(before: string, after: string) {
    const mark = this.all("[data-item=compaction]").at(-1)
    const call = (target: string) =>
      this.all("[data-item=tool-call]").find((c) =>
        c.textContent?.includes(target)
      )
    const [a, b] = [call(before), call(after)]
    if (!mark || !a || !b) return false
    const follows = (x: Node, y: Node) =>
      !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING)
    return follows(a, mark) && follows(mark, b)
  }

  /** My last Prompt, as it reads. */
  get prompt() {
    return this.all("[data-prompt-text]").at(-1)?.textContent ?? ""
  }

  /**
   * What the Prompt `text` carried, as its chips show it: each one's name
   * and kind, and whether it is shown, an image by its picture.
   */
  carried(text: string) {
    const prompt = this.all("[data-item=prompt]").find(
      (item) => item.querySelector("[data-prompt-text]")?.textContent === text
    )
    return [
      ...(prompt?.querySelectorAll<HTMLElement>("[data-attached]") ?? []),
    ].map((chip) => ({
      name: chip.dataset.attached,
      kind: chip.dataset.kind,
      shown:
        chip.dataset.kind !== "image" ||
        !!chip.querySelector<HTMLImageElement>("img")?.src.startsWith("data:"),
    }))
  }

  /** The Skill the last Prompt named, as it stands out; undefined if none. */
  get skill() {
    const prompt = this.all("[data-item=prompt]").at(-1)
    return prompt?.querySelector("[data-skill]")?.textContent ?? undefined
  }

  /** The mentions of files in the last Prompt, as they stand out. */
  get mentions() {
    const prompt = this.all("[data-item=prompt]").at(-1)
    return [...(prompt?.querySelectorAll("[data-mention]") ?? [])].map(
      (mention) => mention.textContent
    )
  }

  // ---- Code blocks ----------------------------------------------------------

  private get codeBlock() {
    return this.message?.querySelector<HTMLElement>("[data-code-block]")
  }

  /** The last Message's code block: its label, code, and whether it is highlighted. */
  get code() {
    const block = this.codeBlock
    if (!block) return undefined
    const pre = block.querySelector("pre")
    return {
      label: pre?.dataset.language ?? "",
      text: pre?.textContent ?? "",
      highlighted: pre?.dataset.highlighted === "true",
      copy: copyOf(block),
    }
  }

  async copyCode() {
    await userEvent.click(copyButton(this.codeBlock))
  }

  // ---- Copy a Message -------------------------------------------------------

  /** What the last Message's Copy reads, if it has one. */
  get messageCopy() {
    const message = this.message
    return message ? copyOf(message, ":scope > [data-actions]") : undefined
  }

  async copyMessage() {
    await userEvent.click(
      copyButton(this.message?.querySelector("[data-actions]"))
    )
  }

  // ---- Thinking -------------------------------------------------------------

  private get thinking() {
    return this.all("[data-item=thinking]").at(-1)
  }

  /** The Agent's last thinking: what it says, whether it is open, and what it reads. */
  get thought() {
    const thinking = this.thinking
    if (!thinking) return undefined
    const body = thinking.querySelector("[data-thinking-body]")
    return {
      label: thinking.querySelector("[data-thinking-label]")?.textContent ?? "",
      open:
        thinking
          .querySelector("[data-slot=collapsible]")
          ?.getAttribute("data-state") === "open",
      text: body?.textContent ?? "",
    }
  }

  async openThought(label: string) {
    const trigger = this.thinking?.querySelector<HTMLElement>("button")
    if (!trigger?.textContent?.includes(label))
      throw new Error(`No thinking says "${label}"`)
    await userEvent.click(trigger)
  }

  // ---- Following ------------------------------------------------------------

  private get viewport() {
    return this.session()?.querySelector<HTMLElement>(
      "[data-slot=message-scroller-viewport]"
    )
  }

  /** Whether the newest of the Transcript is in view. */
  get newestInView() {
    const viewport = this.viewport
    const items = this.all("[aria-label=Conversation] [data-item]")
    const newest = items.at(-1)
    if (!viewport || !newest) return false
    const seen = viewport.getBoundingClientRect()
    const { bottom } = newest.getBoundingClientRect()
    return bottom <= seen.bottom + 1 && bottom > seen.top
  }

  /** How far down the Transcript is scrolled. */
  get scrolled() {
    return this.viewport?.scrollTop ?? 0
  }

  /** Scroll the Transcript to its top, with the wheel, as a person does. */
  scrollUp() {
    const viewport = this.viewport!
    viewport.dispatchEvent(
      new WheelEvent("wheel", { deltaY: -2000, bubbles: true })
    )
    viewport.scrollTop = 0
    viewport.dispatchEvent(new Event("scroll"))
  }

  /** Scroll the Transcript to its end, with the wheel, as a person does. */
  scrollDown() {
    const viewport = this.viewport!
    viewport.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 2000, bubbles: true })
    )
    viewport.scrollTop = viewport.scrollHeight
    viewport.dispatchEvent(new Event("scroll"))
  }

  private get latest() {
    return this.session()?.querySelector<HTMLElement>("[data-latest]")
  }

  /** Whether it offers to take me to the newest. */
  get offersLatest() {
    return this.latest?.dataset.active === "true"
  }

  async chooseLatest() {
    await userEvent.click(this.latest!)
  }
}

function copyButton(within: Element | null | undefined) {
  const button = within?.querySelector<HTMLElement>("button[data-copy]")
  if (!button) throw new Error("There is no Copy here")
  return button
}

/** What a Copy button in `within` reads, if there is one. */
function copyOf(within: Element, scope = "") {
  const selector = scope ? `${scope} button[data-copy]` : "button[data-copy]"
  return within.querySelector(selector)?.getAttribute("aria-label") ?? undefined
}
