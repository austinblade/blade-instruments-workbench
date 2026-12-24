import {
  BRIDGE_GLOBAL,
  type DesktopBridge,
  type Updates,
} from "@workbench/desktop-bridge"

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

  readonly bridge: DesktopBridge = {
    version: 1,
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
