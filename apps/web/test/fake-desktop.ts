import {
  BRIDGE_GLOBAL,
  type BrowserPages,
  type DesktopBridge,
  type PageState,
  type Updates,
} from "@workbench/desktop-bridge"

/** Desktop's Browser: each Session's Page is only where it was opened. */
class FakePages implements BrowserPages {
  /** The Session whose Page is on screen, if one is. */
  shown: string | undefined
  private readonly states = new Map<string, PageState>()
  private readonly watchers = new Map<
    string,
    Set<(state: PageState | undefined) => void>
  >()

  async show(sessionId: string) {
    this.shown = sessionId
  }
  async hide(sessionId: string) {
    if (this.shown === sessionId) this.shown = undefined
  }
  async open(sessionId: string, url: string) {
    this.be(sessionId, { url })
  }
  async go() {}
  async pick() {
    return undefined
  }
  watch(sessionId: string, listener: (state: PageState | undefined) => void) {
    const watching = this.watchers.get(sessionId) ?? new Set()
    this.watchers.set(sessionId, watching.add(listener))
    listener(this.states.get(sessionId))
    return () => void watching.delete(listener)
  }

  /** The Session's Page is as `state` says. */
  be(sessionId: string, state: Partial<PageState> & { url: string }) {
    const now = {
      title: "",
      loading: false,
      canGoBack: false,
      canGoForward: false,
      ...state,
    }
    this.states.set(sessionId, now)
    for (const watch of this.watchers.get(sessionId) ?? []) watch(now)
  }
}

/*
 * Desktop, as the Workbench in a `@web` Scenario meets it: the Desktop
 * Bridge on the page, with Updates a Scenario scripts. Absent unless a
 * Scenario installs it, as in a browser.
 */
export class FakeDesktop {
  /** What a check would find: a newer version, or none. */
  private published: string | undefined
  /** Whether a restart was asked for: then it installs until told otherwise. */
  restarted = false
  private updates: Updates = {
    running: "0.1.0",
    state: { kind: "current" },
    automatic: true,
  }
  private readonly listeners = new Set<(updates: Updates) => void>()

  /** Each Session's Page, by its id. */
  readonly pages = new FakePages()

  readonly bridge: DesktopBridge = {
    version: 1,
    browser: this.pages,
    showFolder: async () => {},
    updates: {
      watch: (listener) => {
        this.listeners.add(listener)
        listener(this.updates)
        return () => this.listeners.delete(listener)
      },
      check: async () => {
        // Found, a check fetches it: and a Scenario reads it on its way.
        this.change({
          state: this.published
            ? { kind: "downloading", version: this.published, percent: 0 }
            : { kind: "current", checkedAt: Date.now() },
        })
      },
      setAutomatic: async (automatic) => this.change({ automatic }),
      restart: async () => {
        const { state } = this.updates
        const version =
          state.kind === "ready" ||
          (state.kind === "failed" && state.during === "install")
            ? state.version
            : undefined
        if (!version) return
        this.restarted = true
        this.change({ state: { kind: "installing", version } })
      },
    },
  }

  /** Put the bridge on the page, as Desktop's preload does. */
  install() {
    Object.assign(globalThis, { [BRIDGE_GLOBAL]: this.bridge })
  }

  /** Take it away again, as in a browser. */
  static uninstall() {
    delete (globalThis as Record<string, unknown>)[BRIDGE_GLOBAL]
  }

  /** `version` is published: a check would find it. */
  publish(version: string | undefined) {
    this.published = version
  }

  downloading(version: string) {
    this.change({ state: { kind: "downloading", version, percent: 38 } })
  }

  downloaded(version: string) {
    this.change({
      state: {
        kind: "ready",
        version,
        notes: `https://example.com/releases/${version}`,
      },
    })
  }

  /** Installing `version` failed, for `reason`. */
  couldNotInstall(version: string, reason: string) {
    this.change({
      state: { kind: "failed", during: "install", version, reason },
    })
  }

  set automatic(automatic: boolean) {
    this.change({ automatic })
  }

  get automatic() {
    return this.updates.automatic
  }

  private change(updates: Partial<Updates>) {
    this.updates = { ...this.updates, ...updates }
    for (const listener of this.listeners) listener(this.updates)
  }
}
