import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import type { HostClient } from "@workbench/host-client"
// `pure`: vitest-cucumber runs each step as a test, and the main entry
// unmounts between tests. A Scenario's Workbench lives until `stop`.
import { render, type RenderResult } from "vitest-browser-react/pure"
import { page, userEvent } from "vitest/browser"

import { HostProvider } from "@/modules/connection"

import { ComposerView } from "./composer-view"
import { QuestionCard } from "./question-card"
import { RailView } from "./rail-view"
import { SettingsView } from "./settings-view"
import { ToolCallsView } from "./tool-calls-view"
import { TranscriptView } from "./transcript-view"
import { Route as AppRoute } from "@/routes/_app"
import { Route as IndexRoute } from "@/routes/_app/index"
import { Route as SessionRoute } from "@/routes/_app/sessions.$id"

/*
 * The Workbench as a `@web` Scenario uses it (adr/0006): its own layout and
 * Documents, on a router of their paths kept in memory, as a Client of the
 * Host it is given. It finds things as a person tells them apart: by role
 * and name, and by the `data-` attributes the Workbench sets on what is
 * told by sight; never by class or markup.
 */

function createApp(path: string) {
  const root = createRootRoute()
  const layout = createRoute({
    getParentRoute: () => root,
    id: "_app",
    component: AppRoute.options.component,
  })
  const routeTree = root.addChildren([
    layout.addChildren([
      createRoute({
        getParentRoute: () => layout,
        path: "/",
        component: IndexRoute.options.component,
      }),
      createRoute({
        getParentRoute: () => layout,
        path: "/sessions/$id",
        component: SessionRoute.options.component,
      }),
    ]),
  ])
  return createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
}

export class WorkbenchDriver {
  private screen: RenderResult | undefined
  private router: ReturnType<typeof createApp> | undefined

  /** The Workbench, opened at `path`, as a Client of `client`'s Host. */
  async start(client: HostClient, path = "/") {
    const router = createApp(path)
    this.router = router
    this.screen = await render(
      <HostProvider client={client}>
        <RouterProvider router={router} />
      </HostProvider>
    )
  }

  get pathname() {
    return this.router?.state.location.pathname ?? ""
  }
  get started() {
    return this.screen !== undefined
  }
  async stop() {
    await this.screen?.unmount()
    this.screen = this.router = undefined
  }

  /** The Question the open Session's Agent waits on. */
  readonly question = new QuestionCard(() => this.session())
  /** The open Session's Transcript. */
  readonly transcript = new TranscriptView(() => this.session())
  readonly toolCalls = new ToolCallsView(() => this.session())
  /** The open Session's Composer: what it carries, and the Files list. */
  readonly composer = new ComposerView(() => this.session())
  /** The Rail: its Projects and their Sessions. */
  readonly rail = new RailView(() => this.screen?.container ?? document)

  private session() {
    return document.querySelector<HTMLElement>(
      "[data-document=session][data-status]"
    )
  }

  /** Whether a Session is open and has caught up with its Host. */
  get sessionOpen() {
    return this.session() !== null
  }

  /** Whether the Document asks me to set up my model providers. */
  get setUpShown() {
    return document.querySelector("[data-document=set-up]") !== null
  }

  /** Whether the home, Session, or Set up Document has drawn. */
  get documentReady() {
    return (
      this.sessionOpen ||
      this.setUpShown ||
      document.querySelector("[data-document=front-door]") !== null
    )
  }

  /** The open Session's Status as the Document shows it. */
  get status() {
    return this.session()?.dataset.status
  }

  /** What the Agent has written in the conversation, Message by Message. */
  get agentText() {
    return [
      ...(this.session()?.querySelectorAll("[data-item=message]") ?? []),
    ].map(
      (message) =>
        message.querySelector("[data-markdown]")?.textContent?.trim() ?? ""
    )
  }

  /** Write a Prompt and send it, as a person does. */
  async prompt(text: string) {
    await this.write(text)
    await userEvent.click(this.screen!.getByRole("button", { name: /^Send/ }))
  }

  private get composerField() {
    return this.screen!.getByRole("textbox", { name: "Prompt" })
  }

  /** Write in the Composer, which keeps the focus. */
  async write(text: string) {
    await userEvent.fill(this.composerField, text)
  }

  /** Press a key where the focus is, as `userEvent.keyboard` names it. */
  async press(key: string) {
    await userEvent.keyboard(key)
  }

  /** Press one of the Composer's buttons, by the word it starts with. */
  async pressComposer(button: "Send" | "Steer" | "Queue" | "Stop") {
    await userEvent.click(
      this.screen!.getByRole("button", { name: new RegExp(`^${button}`) })
    )
  }

  /** What the Composer holds. */
  get composerText() {
    return (this.composerField.element() as HTMLTextAreaElement).value
  }

  /** The Waiting Prompts above the Composer: how each waits, and its text. */
  get waiting() {
    return [
      ...(this.session()?.querySelectorAll<HTMLElement>("[data-waiting]") ??
        []),
    ].map((row) => ({ waiting: row.dataset.waiting, text: row.dataset.text }))
  }

  /** The last thing the Transcript shows, as it reads. */
  get transcriptEnd() {
    const items = this.session()?.querySelectorAll(
      "[aria-label=Conversation] > [data-slot=message-scroller-item]"
    )
    return items?.[items.length - 1]?.textContent?.trim()
  }

  // ---- What the Session runs on -------------------------------------------

  private click(selector: string) {
    const found = document.querySelector<HTMLElement>(selector)
    if (!found) throw new Error(`Nothing on screen matches ${selector}`)
    return userEvent.click(found)
  }

  /** The Model the model picker says the Session runs on, as provider/id. */
  get modelShown() {
    return document.querySelector<HTMLElement>("[data-model-picker]")?.dataset
      .modelPicker
  }

  async openModelPicker() {
    await this.click("[data-model-picker]")
  }

  /** Whether the model menu is open. */
  get modelMenuOpen() {
    return document.querySelector("[data-model-menu]") !== null
  }

  /** The Models any open menu lists, as provider/id, in order. */
  get modelsListed() {
    return [
      ...document.querySelectorAll<HTMLElement>("[role=menu] [data-model]"),
    ].map((row) => row.dataset.model)
  }

  /** The providers the model menu lists, each opening onto its Models. */
  get providersListed() {
    return [
      ...document.querySelectorAll<HTMLElement>(
        "[data-model-menu] [data-provider]"
      ),
    ].map((row) => row.dataset.provider)
  }

  /** Search the open model menu. */
  async searchModels(query: string) {
    await userEvent.fill(
      this.screen!.getByRole("searchbox", { name: "Search models" }),
      query
    )
  }

  /** A search's results: each provider's heading, and the Models under it. */
  get modelsFound() {
    return Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>("[data-provider-group]")].map(
        (group) => [
          group.dataset.providerGroup,
          [...group.querySelectorAll<HTMLElement>("[data-model]")].map(
            (row) => row.dataset.model
          ),
        ]
      )
    )
  }

  /** Open a provider's Models in the model menu. */
  async openProvider(providerId: string) {
    await this.click(`[data-model-menu] [data-provider="${providerId}"]`)
  }

  /** Ask the open menu to show its older versions. */
  async showOlderVersions() {
    await this.click('[role=menu] [data-older="hidden"]')
  }

  /** Choose a Model in the open menu, by provider/id. */
  async chooseModel(key: string) {
    await this.click(`[role=menu] [data-model="${key}"]`)
  }

  /** The Thinking Level the thinking picker shows. */
  get thinkingShown() {
    return document.querySelector<HTMLElement>("[data-thinking-picker]")
      ?.dataset.thinkingPicker
  }

  async openThinkingPicker() {
    await this.click("[data-thinking-picker]")
  }

  /** The Thinking Levels the open thinking picker offers. */
  get thinkingOffered() {
    return [
      ...document.querySelectorAll<HTMLElement>(
        "[data-thinking-menu] [data-thinking-level]"
      ),
    ].map((row) => row.dataset.thinkingLevel)
  }

  /** The usage readout below the Composer, if it is there. */
  get usage() {
    const readout = this.session()?.querySelector("[data-usage]")
    if (!readout) return undefined
    const context = readout.querySelector<HTMLElement>("[data-context]")
    return {
      context: context?.textContent ?? undefined,
      warning: context?.dataset.warning !== undefined,
      cost: readout.querySelector("[data-cost]")?.textContent ?? undefined,
    }
  }

  // ---- Settings -------------------------------------------------------------

  /** Open Settings from the Set up page. */
  async openSettingsFromDocument() {
    const setUp = document.querySelector<HTMLElement>("[data-document=set-up]")
    if (!setUp) throw new Error("The Document isn't the Set up page")
    await userEvent.click(
      this.screen!.getByRole("button", { name: "Open Settings" })
    )
  }

  /** Open Settings from the Rail's foot. */
  async openSettingsFromRail() {
    await userEvent.click(
      this.screen!.getByRole("button", { name: "Settings", exact: true })
    )
  }

  /** Skills in Settings, and the buttons there and above the Composer. */
  readonly settings = new SettingsView()

  /** Open Settings' section `title`, with Settings open. */
  async openSettingsSection(title: string) {
    await userEvent.click(
      this.screen!.getByRole("navigation", {
        name: "Settings sections",
      }).getByRole("button", { name: title })
    )
  }

  /** The section Settings shows, if it is open. */
  get settingsSection() {
    return document.querySelector<HTMLElement>("[role=dialog][data-settings]")
      ?.dataset.settings
  }

  /** The Model Providers a group of Accounts lists, in order. */
  providersIn(group: "signed-in" | "popular" | "found") {
    return [
      ...document.querySelectorAll(
        `[data-accounts-group=${group}] [data-provider-name]`
      ),
    ].map((row) => row.getAttribute("data-provider-name"))
  }

  /** Whether `first`'s group comes before `then`'s in Accounts. */
  groupBefore(first: string, then: string) {
    const a = document.querySelector(`[data-accounts-group=${first}]`)
    const b = document.querySelector(`[data-accounts-group=${then}]`)
    if (!a || !b) return false
    return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) > 0
  }

  /** Look past the popular providers for one by name. */
  async findProvider(name: string) {
    await userEvent.click(
      this.screen!.getByRole("button", { name: /^Find another provider/ })
    )
    await userEvent.fill(
      this.screen!.getByRole("searchbox", { name: "Find a provider" }),
      name
    )
  }

  /** Press a Model Provider's button in Accounts: "API key" or "Sign in". */
  async pressFor(provider: string, button: "API key" | "Sign in") {
    const row = page.getByRole("listitem").filter({
      has: page.getByText(provider, { exact: true }),
    })
    await userEvent.click(row.getByRole("button", { name: button }))
  }

  /** The open sign-in dialog's title, if one is open. */
  get signInTitle() {
    return document
      .querySelector("[data-sign-in] [data-slot=dialog-title]")
      ?.textContent?.trim()
  }

  /** Paste a code from the provider's page into the browser sign-in. */
  async pasteCode(code: string) {
    await userEvent.click(
      this.screen!.getByRole("button", {
        name: "It didn't open, or asked for a code",
      })
    )
    await userEvent.fill(
      this.screen!.getByRole("textbox", { name: "Paste the code" }),
      code
    )
    await userEvent.click(
      this.screen!.getByRole("button", { name: "Continue" })
    )
  }

  /** The device code the sign-in dialog shows, and where it says to enter it. */
  get deviceCode() {
    const shown = document.querySelector("[data-sign-in] [data-device-code]")
    return (
      shown && {
        code: shown.textContent?.trim(),
        site: shown.getAttribute("data-site"),
      }
    )
  }
}
