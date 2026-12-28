import type { Page } from "playwright"

/*
 * The Workbench in Desktop's window, as a `@desktop` Scenario uses it
 * (adr/0006). It finds things as a person tells them apart: by role and
 * name, and by the `data-` attributes the Workbench sets on what is told by
 * sight; never by class or markup.
 */
export class WorkbenchDriver {
  private readonly page: Page

  constructor(page: Page) {
    this.page = page
  }

  /** The origin the window loaded the Workbench from. */
  get origin() {
    return new URL(this.page.url()).origin
  }

  /** Whether the Workbench is on screen and its Rail has drawn. */
  async shown() {
    await this.page.locator("[data-rail]").waitFor()
    return true
  }

  /** The Sessions the Rail lists under the Project `name`, opening it. */
  async sessionsUnder(name: string) {
    const project = this.project(name)
    await project.waitFor()
    const folder = project.getByTestId(/^fold /)
    if ((await folder.getAttribute("aria-expanded")) === "false")
      await folder.click()
    return project.locator("[data-session]").count()
  }

  /** Choose `path` (under `~`) on the front door, ready for its first Prompt. */
  async openSession(path: string) {
    await this.page.locator("[data-project-chip]").click()
    await this.page.getByRole("button", { name: /Add a Project…/ }).click()
    for (const part of path.replace(/^~\//, "").split("/").filter(Boolean)) {
      await this.page.locator(`[data-folder="${part}"]`).click()
    }
    await this.page.getByRole("button", { name: "Use this folder" }).click()
  }

  /** Open Settings at its section `title`, from the Rail's foot. */
  async openSettingsAt(title: string) {
    await this.page
      .getByRole("button", { name: "Settings", exact: true })
      .click()
    await this.page
      .getByRole("navigation", { name: "Settings sections" })
      .getByRole("button", { name: title })
      .click()
  }

  /** Press the button in Settings that reads `text`, opening Settings if need be. */
  async chooseInSettings(text: string) {
    const settings = this.page.getByRole("dialog", { name: "Settings" })
    if (!(await settings.count()))
      await this.page
        .getByRole("button", { name: "Settings", exact: true })
        .click()
    await settings.getByRole("button", { name: text, exact: true }).click()
  }

  /** Whether the Rail's foot says an Update is ready, waiting until it does. */
  async updateReady() {
    await this.page
      .locator("[data-rail-foot]")
      .getByRole("button", { name: "Update ready" })
      .waitFor()
    return true
  }

  /** Start signing in to the provider `name` through the browser, in Settings. */
  async signInThroughBrowser(name: string) {
    // From the Rail's foot, which is always there.
    await this.openSettingsAt("Accounts")
    await this.page
      .getByRole("listitem")
      .filter({ has: this.page.getByText(name, { exact: true }) })
      .getByRole("button", { name: "Sign in" })
      .click()
    await this.page
      .getByRole("dialog", { name: `Sign in with ${name}` })
      .waitFor()
  }

  /** Write a Prompt in the open Session (or front door) and send it. */
  async prompt(text: string) {
    await this.page.getByRole("textbox", { name: "Prompt" }).fill(text)
    await this.page.getByRole("button", { name: /^(Send|Start)/ }).click()
  }

  /**
   * What the Agent has written in a Session's conversation. With none open,
   * the first Session under `project` is opened from the Rail first.
   */
  async agentText(project: string) {
    if (!(await this.session.count())) {
      await this.sessionsUnder(project)
      await this.project(project).locator("[data-session]").first().click()
      await this.session.waitFor()
    }
    return this.session
      .locator("[data-item=message] [data-markdown]")
      .allTextContents()
  }

  /** Open the Session the Rail calls `name`, under `project`. */
  async openNamed(project: string, name: string) {
    await this.sessionsUnder(project)
    await this.project(project).locator(`[data-session-name="${name}"]`).click()
    await this.session.waitFor()
  }

  /** Click the link `name` in the open Session's Transcript. */
  async clickLink(name: string) {
    await this.session.getByRole("link", { name }).click()
  }

  /** The name of the Session the Workbench has open, as the Rail marks it. */
  async openSessionName() {
    const open = this.page.locator("[data-rail] [aria-current=page]").first()
    if (!(await open.count())) return undefined
    return open.getAttribute("data-session-name")
  }

  /** Show the Browser in the Canvas, as its Tab does. */
  async openBrowser() {
    await this.session.waitFor()
    if (await this.browser.isVisible()) return
    const show = this.page.getByRole("button", { name: "Show the Canvas" })
    const hide = this.page.getByRole("button", { name: "Hide the Canvas" })
    await show.or(hide).first().waitFor()
    if (await show.isVisible()) await show.click()
    const tab = this.page.getByRole("tab", { name: "Browser", exact: true })
    if (await tab.isVisible()) await tab.click()
    else {
      await this.page.getByRole("button", { name: "Open a view" }).click()
      await this.page
        .locator("[data-slot=workbench-tab-picker] [data-view]")
        .filter({ hasText: "Browser" })
        .click()
    }
    await this.browser.waitFor()
  }

  /** Type `address` in the Browser, and go there. */
  async enterAddress(address: string) {
    const field = this.browser.getByRole("textbox", { name: "Address" })
    await field.fill(address)
    await field.press("Enter")
  }

  /** Start picking an element, with the Browser's own button. */
  async pickElement() {
    await this.browser.getByRole("button", { name: "Pick an element" }).click()
  }

  /** What the Composer has attached, as each chip reads. */
  async attached() {
    return this.page
      .getByRole("form", { name: "Composer" })
      .locator("[data-attached]")
      .allTextContents()
  }

  private get browser() {
    return this.page.locator("[data-browser]")
  }

  /** The open Session's Document, once it has caught up. */
  private get session() {
    return this.page.locator("[data-document=session][data-status]")
  }

  private project(name: string) {
    return this.page.locator(`[data-rail] [data-project-name="${name}"]`)
  }
}
