import { nativeImage, type WebContentsView } from "electron"

import type { BrowserAsk, BrowserReading } from "@workbench/host-client"
import type { PageState } from "@workbench/desktop-bridge"

import { perform } from "./acting.ts"
import { Controls } from "./controls.ts"
import { answerDialogs } from "./dialogs.ts"
import { DevTools } from "./devtools.ts"

type Wait = Extract<BrowserAsk, { kind: "wait" }>
type Act = Extract<BrowserAsk, { kind: "act" }>

const TEXT_LIMIT = 20_000
const CONSOLE_LIMIT = 50
/** How wide a screenshot is at most: a Model reads a picture by its size. */
const PICTURE_WIDTH = 1280
/** How long a Page that goes on loading is waited for. */
const LOAD_MS = 20_000
const ABORTED = -3

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * One Session's Page (adr/0015): what a person and the Agent both use.
 * What the Agent asks is done one thing at a time.
 */
export class Page {
  readonly view: WebContentsView
  private readonly devtools: DevTools
  private readonly controls: Controls
  private readonly console: BrowserReading["console"] = []
  private notes: string[] = []
  private failed: { url: string; error: string } | undefined
  private acceptDialogs = false
  /** How many asks need the Page awake now. */
  private awake = 0
  private last: Promise<unknown> = Promise.resolve()
  shown = false

  constructor(view: WebContentsView, changed: () => void) {
    this.view = view
    this.devtools = new DevTools(view.webContents)
    this.controls = new Controls(this.devtools)
    this.devtools.heard = (method, params, session) =>
      this.heard(method, params, session)
    const contents = view.webContents
    answerDialogs(contents, (message) => this.answerDialog(message))
    contents.on("did-start-navigation", (details) => {
      if (!details.isMainFrame || details.isSameDocument) return
      this.failed = undefined
      this.console.length = 0
    })
    contents.on("did-navigate", () => this.controls.forget())
    contents.on("did-fail-load", (_event, code, error, url, isMainFrame) => {
      if (!isMainFrame || code === ABORTED) return
      this.failed = { url, error }
      changed()
    })
    contents.on(
      "console-message",
      ({ level, message, sourceId, lineNumber }) => {
        if (level !== "warning" && level !== "error") return
        const source = sourceId ? { source: `${sourceId}:${lineNumber}` } : {}
        this.console.push({ level, message: message.slice(0, 1000), ...source })
        if (this.console.length > CONSOLE_LIMIT) this.console.shift()
      }
    )
    contents.on("did-start-loading", changed)
    contents.on("did-stop-loading", changed)
    contents.on("did-navigate", changed)
    contents.on("did-navigate-in-page", changed)
    contents.on("page-title-updated", changed)
  }

  private get contents() {
    return this.view.webContents
  }

  get state(): PageState {
    const { navigationHistory: history } = this.contents
    return {
      url: this.failed?.url ?? this.contents.getURL(),
      title: this.contents.getTitle(),
      loading: this.contents.isLoading(),
      canGoBack: history.canGoBack(),
      canGoForward: history.canGoForward(),
      ...(this.failed ? { error: this.failed.error } : {}),
    }
  }

  /** Open `url`, and wait until it has loaded, or for long enough. */
  async open(url: string) {
    await Promise.race([
      this.contents.loadURL(url).catch((failed: { errno?: number }) => {
        // The page went elsewhere at once: that one is waited for.
        if (failed.errno !== ABORTED) return
      }),
      sleep(LOAD_MS),
    ])
    await this.settled()
    if (this.failed)
      throw new Error(`Couldn't open ${url}: ${this.failed.error}.`)
  }

  go(to: "back" | "forward" | "reload") {
    const { navigationHistory: history } = this.contents
    if (to === "reload") {
      // Reloading what failed to load loads nothing: open it again.
      if (this.failed)
        void this.contents.loadURL(this.failed.url).catch(() => {})
      else this.contents.reload()
      return true
    }
    if (to === "back" ? !history.canGoBack() : !history.canGoForward())
      return false
    if (to === "back") history.goBack()
    else history.goForward()
    return true
  }

  /** Do what the Agent asked, after what it asked before, and read the Page. */
  ask(ask: BrowserAsk, signal: AbortSignal): Promise<BrowserReading> {
    const turn = this.last.then(async () => {
      signal.throwIfAborted()
      this.notes = []
      // DevTools waits for a first document: a new Page loads, then wakes.
      const first = ask.kind === "open" && !this.contents.getURL()
      if (first) await this.run(ask, signal)
      await this.wake()
      try {
        await (first ? this.settled() : this.run(ask, signal))
        return await this.read(ask.kind === "read" && ask.screenshot)
      } finally {
        await this.rest()
      }
    })
    // Given up on, it holds up nothing that is asked after it.
    const givenUp = new Promise<never>((_done, failed) =>
      signal.addEventListener("abort", () => failed(new Error("Stopped.")))
    )
    const done = Promise.race([turn, givenUp])
    this.last = done.catch(() => {})
    return done
  }

  private async run(ask: BrowserAsk, signal: AbortSignal) {
    switch (ask.kind) {
      case "open":
        return this.open(ask.url)
      case "go":
        if (!this.go(ask.to))
          throw new Error(`There is no page to go ${ask.to} to.`)
        await this.settled()
        if (this.failed)
          throw new Error(
            `Couldn't open ${this.failed.url}: ${this.failed.error}.`
          )
        return
      case "act":
        return this.act(ask, signal)
      case "wait":
        return this.wait(ask, signal)
    }
  }

  private async act({ act, site, acceptDialogs }: Act, signal: AbortSignal) {
    this.acceptDialogs = acceptDialogs
    const { devtools, controls, shown } = this
    // A file chooser would open in front of the person.
    await this.interceptFiles(true)
    try {
      await perform({ devtools, controls, shown, signal }, act, site)
      await this.settled()
    } finally {
      this.acceptDialogs = false
      await this.interceptFiles(false)
    }
  }

  private async interceptFiles(enabled: boolean) {
    for (const session of this.devtools.sessions)
      await this.devtools
        .send("Page.setInterceptFileChooserDialog", { enabled }, session)
        .catch(() => {})
  }

  /** What an action set off has had time to start, and what loads has loaded. */
  private async settled() {
    await sleep(150)
    for (let ms = 0; this.contents.isLoading() && ms < LOAD_MS / 2; ms += 50)
      await sleep(50)
    await sleep(100)
  }

  private async wait(wait: Wait, signal: AbortSignal) {
    const { text, gone, address, seconds } = wait
    const until = Date.now() + seconds * 1000
    while (Date.now() < until) {
      signal.throwIfAborted()
      const shows = text || gone ? await this.text() : ""
      const loading = !text && !gone && !address && this.contents.isLoading()
      if (
        !loading &&
        (!text || shows.includes(text)) &&
        (!gone || !shows.includes(gone)) &&
        (!address || this.contents.getURL().includes(address))
      )
        return
      await sleep(200)
    }
    throw new Error(
      `Waited ${seconds} seconds, and it didn't happen. Read the page with browser_read to see how it is.`
    )
  }

  /** What a person reads on the Page, its frames' after its own. */
  private async text() {
    const texts: string[] = []
    for (const frame of await this.devtools.frames())
      texts.push(
        await this.devtools
          .evaluate<string>(frame, "document.body?.innerText ?? ''")
          .catch(() => "")
      )
    return texts.filter((text) => text?.trim()).join("\n\n")
  }

  private async read(screenshot: boolean): Promise<BrowserReading> {
    const text = await this.text()
    const controls = await this.controls.read(await this.devtools.frames())
    return {
      url: this.contents.getURL(),
      title: this.contents.getTitle(),
      text: text.slice(0, TEXT_LIMIT),
      truncated: text.length > TEXT_LIMIT,
      console: [...this.console],
      ...controls,
      notes: this.notes,
      ...(screenshot ? { screenshot: await this.picture() } : {}),
    }
  }

  private async picture() {
    const { data } = await this.devtools.send<{ data: string }>(
      "Page.captureScreenshot",
      { format: "png" }
    )
    let image = nativeImage.createFromBuffer(Buffer.from(data, "base64"))
    if (image.getSize().width > PICTURE_WIDTH)
      image = image.resize({ width: PICTURE_WIDTH })
    return {
      mimeType: "image/jpeg",
      data: image.toJPEG(80).toString("base64"),
    }
  }

  /**
   * A Page nobody can see stops drawing, and input waits for its next frame
   * (spikes/browser/FINDINGS.md). Focus emulation with a small screencast
   * keeps it drawing, only while the Agent needs it.
   */
  private async wake() {
    await this.devtools.attach()
    if (this.awake++ > 0) return
    await this.devtools.send("Emulation.setFocusEmulationEnabled", {
      enabled: true,
    })
    await this.devtools.send("Page.startScreencast", {
      format: "jpeg",
      quality: 1,
      maxWidth: 16,
      maxHeight: 16,
    })
  }

  private async rest() {
    if (--this.awake > 0 || this.contents.isDestroyed()) return
    await this.devtools.send("Page.stopScreencast").catch(() => {})
    await this.devtools
      .send("Emulation.setFocusEmulationEnabled", { enabled: false })
      .catch(() => {})
  }

  private heard(
    method: string,
    params: Record<string, unknown>,
    session?: string
  ) {
    const send = (reply: string, more = {}) =>
      void this.devtools.send(reply, more, session).catch(() => {})
    if (method === "Page.screencastFrame")
      send("Page.screencastFrameAck", { sessionId: params.sessionId })
    else if (method === "Page.fileChooserOpened")
      this.notes.push(
        "It asked for a file. Only the person can choose one, so nothing was chosen."
      )
  }

  /** A person using the Page answers its dialogs themselves: undefined. */
  private answerDialog(message: string) {
    if (!this.awake && this.shown) return undefined
    const accepted = this.acceptDialogs
    this.notes.push(
      `It opened a dialog, ${accepted ? "accepted" : "dismissed"}: ${message}`
    )
    return accepted
  }
}
