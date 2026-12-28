import type { BrowserWindow } from "electron"

import type { PageBounds, PageState } from "@workbench/desktop-bridge"
import type { BrowserAsk, BrowserReading } from "@workbench/host-client"

import type { pageAddresses } from "./addresses.ts"
import { newPage } from "./page-session.ts"
import { Page } from "./page.ts"
import { pickOn } from "./picker.ts"
import { isWebUrl, reachesHost } from "./rules.ts"

type Watcher = (state: PageState | undefined) => void

const NONE =
  "No page is open in this Session's Browser. Open one with browser_navigate."
/** A Page nobody has looked at yet is a laptop's size. */
const UNSEEN = { x: 0, y: 0, width: 1280, height: 800 }

/** Whole pixels of the window's, from CSS pixels at its zoom. */
export function inWindow(bounds: PageBounds, zoom: number) {
  const { x, y, width, height } = bounds
  const values = [x, y, width, height].map((n) => Math.round(n * zoom))
  if (!values.every(Number.isFinite)) return undefined
  const [left, top, wide, high] = values as [number, number, number, number]
  return {
    x: Math.max(0, left),
    y: Math.max(0, top),
    width: Math.max(0, wide),
    height: Math.max(0, high),
  }
}

/**
 * Desktop's Browser (adr/0015): a Page for each Session, made when it is
 * first needed and drawn over the Workbench's window where its View says.
 */
export class Pages {
  private readonly pages = new Map<string, Page>()
  private readonly watchers = new Map<string, Set<Watcher>>()
  private readonly window: BrowserWindow
  private readonly origin: string
  private readonly addresses: ReturnType<typeof pageAddresses>

  constructor(
    window: BrowserWindow,
    origin: string,
    addresses: ReturnType<typeof pageAddresses>
  ) {
    this.window = window
    this.origin = origin
    this.addresses = addresses
  }

  /** A Session's Page, opened where it was if Desktop has quit since. */
  private page(sessionId: string) {
    const url = this.addresses.of(sessionId)
    const open = this.pages.get(sessionId)
    if (open || !url) return open
    const page = this.make(sessionId)
    void page.view.webContents.loadURL(url).catch(() => {})
    return page
  }

  private make(sessionId: string) {
    const view = newPage(this.origin)
    const page = new Page(view, () => this.changed(sessionId))
    view.setBounds(UNSEEN)
    view.setVisible(false)
    this.window.contentView.addChildView(view)
    this.pages.set(sessionId, page)
    return page
  }

  private changed(sessionId: string) {
    const page = this.pages.get(sessionId)
    if (!page) return
    const { state } = page
    if (!state.error) this.addresses.keep(sessionId, state.url)
    for (const watch of this.watchers.get(sessionId) ?? []) watch(state)
  }

  private mayOpen(url: unknown): url is string {
    return isWebUrl(url) && !reachesHost(url, this.origin)
  }

  // ---- For the person, through the Desktop Bridge --------------------------

  show(sessionId: string, bounds: PageBounds) {
    const at = inWindow(bounds, this.window.webContents.getZoomFactor())
    const page = this.page(sessionId)
    if (!at || !page) return
    for (const [id, other] of this.pages) if (id !== sessionId) hidden(other)
    page.view.setBounds(at)
    page.view.setVisible(true)
    page.shown = true
  }

  hide(sessionId: string) {
    const page = this.pages.get(sessionId)
    if (page) hidden(page)
  }

  /** The Workbench's window is loading again: nothing says where Pages go. */
  hideAll() {
    for (const page of this.pages.values()) hidden(page)
    this.watchers.clear()
  }

  open(sessionId: string, url: string) {
    if (!this.mayOpen(url)) return
    const page = this.pages.get(sessionId) ?? this.make(sessionId)
    void page.open(url).catch(() => {})
  }

  go(sessionId: string, to: "back" | "forward" | "reload") {
    this.pages.get(sessionId)?.go(to)
  }

  async pick(sessionId: string) {
    const page = this.pages.get(sessionId)
    return page && pickOn(page.view.webContents)
  }

  /** Hear a Session's Page, now and on every change. */
  watch(sessionId: string, watcher: Watcher) {
    const watching = this.watchers.get(sessionId) ?? new Set()
    this.watchers.set(sessionId, watching.add(watcher))
    watcher(this.page(sessionId)?.state)
    return () => void watching.delete(watcher)
  }

  // ---- For the Agent, through the Host -------------------------------------

  readonly ask = async (
    sessionId: string,
    ask: BrowserAsk,
    signal: AbortSignal
  ): Promise<BrowserReading> => {
    if (ask.kind === "open") {
      if (!this.mayOpen(ask.url))
        throw new Error("The Browser doesn't open that address.")
      return (this.pages.get(sessionId) ?? this.make(sessionId)).ask(
        ask,
        signal
      )
    }
    const page = this.page(sessionId)
    if (!page) throw new Error(NONE)
    return page.ask(ask, signal)
  }

  /** Close the Pages of Sessions archived or deleted, and forget the latter's. */
  keepOnly(sessions: readonly { id: string; archived: boolean }[]) {
    const open = new Set(sessions.filter((s) => !s.archived).map((s) => s.id))
    for (const [id, page] of this.pages) {
      if (open.has(id)) continue
      this.pages.delete(id)
      this.window.contentView.removeChildView(page.view)
      page.view.webContents.close()
    }
    this.addresses.only(new Set(sessions.map((s) => s.id)))
  }
}

function hidden(page: Page) {
  page.view.setVisible(false)
  page.shown = false
}
