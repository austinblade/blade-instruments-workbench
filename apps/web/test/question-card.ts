import { userEvent } from "vitest/browser"

/*
 * The Question card above the Composer, as a person reads and answers it,
 * for the WorkbenchDriver (workbench-driver.tsx).
 */
export class QuestionCard {
  private readonly session: () => HTMLElement | null

  constructor(session: () => HTMLElement | null) {
    this.session = session
  }

  private get card() {
    return this.session()?.querySelector<HTMLElement>("[data-question]")
  }

  /** What the Question asks, if one is shown. */
  get title() {
    return this.card?.querySelector("h3")?.textContent ?? undefined
  }

  /** Whether the Question sits right above the Composer's part of the Document. */
  get aboveComposer() {
    const card = this.card
    const composer = this.session()?.querySelector(
      "textarea[aria-label=Prompt]"
    )
    if (!card || !composer) return false
    return (
      card.getBoundingClientRect().bottom <=
      composer.getBoundingClientRect().top
    )
  }

  /** Choose one of its choices. */
  async choose(choice: string) {
    const button = [
      ...(this.card?.querySelectorAll<HTMLButtonElement>("li button") ?? []),
    ].find((b) => b.textContent?.endsWith(choice))
    if (!button) throw new Error(`The Question offers no "${choice}"`)
    await userEvent.click(button)
  }
}
