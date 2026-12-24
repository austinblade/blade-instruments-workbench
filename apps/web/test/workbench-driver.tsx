import { RouterProvider } from "@tanstack/react-router"
import type { HostClient } from "@workbench/host-client"
// `pure`: vitest-cucumber runs each step as a test, and the main entry
// unmounts between tests. A Scenario's Workbench lives until `stop`.
import { render, type RenderResult } from "vitest-browser-react/pure"
import { userEvent } from "vitest/browser"

import { HostProvider } from "@/modules/connection"

import {
  CanvasFixtureStore,
  FixtureCanvas,
  createTestApp,
} from "./canvas-fixtures"
import { AccountsView } from "./accounts-view"
import { ComposerView } from "./composer-view"
import { QuestionCard } from "./question-card"
import { RailView } from "./rail-view"
import { SettingsView } from "./settings-view"
import { ToolCallsView } from "./tool-calls-view"
import { TranscriptView } from "./transcript-view"

/*
 * The Workbench as a `@web` Scenario uses it (adr/0006): its own layout and
 * Documents, on a router of their paths kept in memory, as a Client of the
 * Host it is given. It finds things as a person tells them apart: by role
 * and name, and by the `data-` attributes the Workbench sets on what is
 * told by sight; never by class or markup.
 */

export class WorkbenchDriver {
  private screen: RenderResult | undefined
  private router: ReturnType<typeof createTestApp> | undefined
  private readonly canvasStore = new CanvasFixtureStore()

  /** The Workbench, opened at `path`, as a Client of `client`'s Host. */
  async start(client: HostClient, path = "/") {
    const router = createTestApp(path)
    this.router = router
    this.screen = await render(
      <HostProvider client={client}>
        <FixtureCanvas store={this.canvasStore}>
          <RouterProvider router={router} />
        </FixtureCanvas>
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

  /** Offer fixture Canvas Views for `@web` Canvas Scenarios. */
  setCanvasViews(names: readonly string[]) {
    this.canvasStore.set(names)
  }

  /** Unmount and remount the Workbench at its current path. */
  async reload(client: HostClient) {
    const path = this.pathname || "/"
    await this.stop()
    await this.start(client, path)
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
    await this.pressComposer("Send")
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
  async pressComposer(button: "Send" | "Stop") {
    await userEvent.click(
      this.screen!.getByRole("form", { name: "Composer" }).getByRole("button", {
        name: new RegExp(`^${button}`),
      })
    )
  }

  /** What the Composer's one button does now: Send, or Stop. */
  get composerAction() {
    const form = this.session()?.querySelector("form[aria-label=Composer]")
    const labels = [...(form?.querySelectorAll("button") ?? [])]
      .map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim() ?? "")
      .filter((label) => /^(Send|Stop)/.test(label))
    return labels.length === 1 ? labels[0] : labels.join(" and ")
  }

  /** What the Composer holds. */
  get composerText() {
    return (this.composerField.element() as HTMLTextAreaElement).value
  }

  /** The Suggested Prompt the Composer offers, if it offers one. */
  get composerSuggests() {
    const field = this.composerField.element() as HTMLTextAreaElement
    return field.dataset.suggested ?? null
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

  /** The names the model menu gives the providers it lists. */
  get providerNamesListed() {
    return [
      ...document.querySelectorAll<HTMLElement>(
        "[data-model-menu] [data-provider]"
      ),
    ].map((row) =>
      row.querySelector(":scope > span > span:first-child")?.textContent?.trim()
    )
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

  /** The Thinking Level the model picker shows beside the Model. */
  get thinkingShown() {
    return document.querySelector<HTMLElement>("[data-model-picker]")?.dataset
      .thinking
  }

  /** The Thinking Levels the open model menu offers. */
  get thinkingOffered() {
    return [
      ...document.querySelectorAll<HTMLElement>(
        "[data-model-menu] [data-thinking-level]"
      ),
    ].map((row) => row.dataset.thinkingLevel)
  }

  /** What the model picker's trigger reads. */
  get modelPickerText() {
    return document.querySelector("[data-model-picker]")?.textContent ?? ""
  }

  /** Put focus on a Thinking Level in the open model menu, then press `keys`. */
  async pressOnThinking(level: string, keys: string) {
    const found = document.querySelector<HTMLElement>(
      `[data-model-menu] [data-thinking-level="${level}"]`
    )
    if (!found) throw new Error(`The model menu offers no "${level}" thinking`)
    found.focus()
    await userEvent.keyboard(keys)
  }

  /** Choose a Thinking Level in the open model menu. */
  async chooseThinking(level: string) {
    await this.click(`[data-model-menu] [data-thinking-level="${level}"]`)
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

  /** Open the context meter's popover, below the Composer. */
  async openContextMeter() {
    await this.click("[data-usage] [data-context]")
  }

  /** The context meter's open popover, as it reads; undefined if shut. */
  get contextMeter() {
    const popover = document.querySelector<HTMLElement>("[data-context-meter]")
    if (!popover) return undefined
    const compactNow =
      popover.querySelector<HTMLButtonElement>("[data-compact-now]")
    return {
      tokens:
        popover.querySelector("[data-context-tokens]")?.textContent?.trim() ??
        undefined,
      compactNow: compactNow ? !compactNow.disabled : undefined,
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

  /** Accounts in Settings, and the sign-in dialogs. */
  readonly accounts = new AccountsView()
}
