import { page, userEvent } from "vitest/browser"

/*
 * The Composer as a `@web` Scenario reads it, beyond its text and buttons
 * (workbench-driver.tsx): what is attached to the Prompt, what it says
 * when it refuses a file, and the Files list `@` opens. It finds each by
 * role and name, or by the `data-` attributes the Workbench sets.
 */
export class ComposerView {
  private readonly root: () => HTMLElement | null

  constructor(root: () => HTMLElement | null) {
    this.root = root
  }

  private get form() {
    const form = this.root()?.querySelector<HTMLFormElement>(
      "form[aria-label=Composer]"
    )
    if (!form) throw new Error("There is no Composer")
    return form
  }

  private get field() {
    return this.form.querySelector("textarea")!
  }

  /** Paste `files` into the Composer's field, as from the clipboard. */
  paste(files: File[]) {
    const clipboardData = new DataTransfer()
    for (const file of files) clipboardData.items.add(file)
    this.field.focus()
    this.field.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      })
    )
  }

  /** Drag `files` over the Composer and drop them on it. */
  drop(files: File[]) {
    const dataTransfer = new DataTransfer()
    for (const file of files) dataTransfer.items.add(file)
    for (const type of ["dragenter", "dragover", "drop"])
      this.form.dispatchEvent(
        new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true })
      )
  }

  /** What is attached to the Prompt: each one's name and kind, in order. */
  get attached() {
    return [...this.form.querySelectorAll<HTMLElement>("[data-attached]")].map(
      (chip) => ({ name: chip.dataset.attached, kind: chip.dataset.kind })
    )
  }

  /** Take an attachment off with its Remove. */
  async remove(name: string) {
    await userEvent.click(
      page.elementLocator(this.form).getByRole("button", {
        name: `Remove ${name}`,
      })
    )
  }

  /**
   * What the Composer says when it refuses something, if it does; or else
   * where I am in the Prompts I am recalling.
   */
  get says() {
    const note = this.form.querySelector("[role=alert], [data-recalling]")
    return note?.textContent ?? undefined
  }

  /** Choose from the Composer's + menu. */
  async add(item: string) {
    await userEvent.click(
      page.elementLocator(this.form).getByRole("button", {
        name: "Add to this Prompt",
      })
    )
    await userEvent.click(page.getByRole("menuitem", { name: item }))
  }

  private get files() {
    return this.root()?.querySelector<HTMLElement>(
      "form[aria-label=Composer] [role=listbox][aria-label=Files]"
    )
  }

  /** The files the Files list offers, in order; undefined if it is closed. */
  get filesOffered() {
    const files = this.files
    if (!files) return undefined
    return [...files.querySelectorAll<HTMLElement>("[role=option]")].map(
      (option) => option.dataset.path
    )
  }

  /** Choose a file from the Files list, if it is open: false if it isn't. */
  async chooseFile(path: string) {
    const option = this.files?.querySelector(`[data-path="${path}"]`)
    if (!option) return false
    await userEvent.click(page.elementLocator(option))
    return true
  }

  private get skills() {
    return this.root()?.querySelector<HTMLElement>(
      "form[aria-label=Composer] [role=listbox][aria-label=Skills]"
    )
  }

  /**
   * The Skills the Skills list offers, in order: each one's name, where it
   * comes from and what it does. Undefined if the list is closed.
   */
  get skillsOffered() {
    const skills = this.skills
    if (!skills) return undefined
    return [...skills.querySelectorAll<HTMLElement>("[role=option]")].map(
      (option) => ({
        name: option.dataset.skill,
        /** A Workbench Command, offered with the Skills. */
        command: option.dataset.command !== undefined,
        unavailable: option.getAttribute("aria-disabled") === "true",
        from: option.querySelector("[data-skill-from]")?.textContent,
        description: option.querySelector("[data-skill-description]")
          ?.textContent,
      })
    )
  }

  /** What the Skills list says when it offers none, if it is open. */
  get skillsSay() {
    return this.skills?.querySelector("p")?.textContent ?? undefined
  }

  /** Type into the Composer's field, key by key, as a person does. */
  async type(text: string) {
    await userEvent.click(page.elementLocator(this.field))
    await userEvent.keyboard(text.replaceAll("{", "{{").replaceAll("[", "[["))
  }
}
