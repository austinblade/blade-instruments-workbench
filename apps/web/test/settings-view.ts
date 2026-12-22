import { page, userEvent } from "vitest/browser"

/*
 * Settings as a `@web` Scenario reads it, beyond opening it
 * (workbench-driver.tsx): Skills, and the buttons a person presses there
 * or in a list above the Composer, found by what they read.
 */
export class SettingsView {
  /**
   * Press the button or link that reads `text` in Settings, above the
   * Composer or at the Rail's foot, if there is one showing: false if not.
   */
  async choose(text: string) {
    const button = this.button(text)
    if (!button) return false
    await userEvent.click(page.elementLocator(button))
    return true
  }

  /** The button that reads `text` in Settings, above the Composer or at the Rail's foot. */
  button(text: string) {
    return [
      ...document.querySelectorAll<HTMLElement>(
        "[role=dialog][data-settings] button, form[aria-label=Composer] [role=listbox] button, [data-rail-foot] button"
      ),
    ].find((b) => b.textContent?.trim() === text)
  }

  /** What General in Settings says, all of it; undefined unless it shows. */
  get generalText() {
    return document.querySelector("[data-general]")?.textContent ?? undefined
  }

  /** The switch named `name` in Settings. */
  switchNamed(name: string) {
    const label = [
      ...document.querySelectorAll<HTMLElement>("[role=dialog] [id]"),
    ].find((el) => el.textContent?.trim() === name)
    return label
      ? document.querySelector<HTMLElement>(
          `[role=switch][aria-labelledby="${label.id}"]`
        )
      : null
  }

  /** The Skills Settings lists on this Host: each one's name and what it says. */
  get skills() {
    return [
      ...document.querySelectorAll<HTMLElement>("[data-skills] [data-skill]"),
    ].map((row) => ({
      name: row.dataset.skill,
      says: row.querySelector("[data-skill-description]")?.textContent,
    }))
  }

  /** The Host's skills folder, as Skills in Settings shows it. */
  get skillsFolder() {
    return (
      document.querySelector("[data-skills-folder] code")?.textContent ??
      undefined
    )
  }

  /** What Skills in Settings says, all of it. */
  get skillsText() {
    return document.querySelector("[data-skills]")?.textContent ?? ""
  }
}
