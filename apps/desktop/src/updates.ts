import type { UpdateState, Updates } from "@workbench/desktop-bridge"

import type { UpdateSource } from "./update-source.ts"

/*
 * Desktop's Update (CONTEXT.md): it looks for a newer version, fetches it
 * in the background, and installs it only when the person restarts from
 * Settings; never while a Session's Agent works or waits on them, since a
 * new version replaces the Host.
 */

/** Where the person's choice of background downloads is kept. */
export type AutomaticStore = {
  read(): boolean
  write(automatic: boolean): void
}

/** How often Desktop looks, with background downloads on. */
export const CHECK_EVERY_MS = 4 * 60 * 60 * 1000

const RELEASES =
  "https://github.com/austinblade/blade-instruments-workbench/releases/tag"

export class DesktopUpdates {
  private state: UpdateState = { kind: "current" }
  private automatic: boolean
  private readonly listeners = new Set<(updates: Updates) => void>()
  private readonly running: string
  private readonly source: UpdateSource
  private readonly store: AutomaticStore
  private readonly holds: () => boolean
  private readonly now: () => number

  constructor(options: {
    /** The version running now. */
    running: string
    source: UpdateSource
    store: AutomaticStore
    /** Whether a Session holds a restart: its Agent works or asks. */
    holds: () => boolean
    now?: () => number
  }) {
    this.running = options.running
    this.source = options.source
    this.store = options.store
    this.holds = options.holds
    this.now = options.now ?? Date.now
    this.automatic = this.store.read()
  }

  get updates(): Updates {
    return {
      running: this.running,
      state: this.state,
      automatic: this.automatic,
    }
  }

  /** Hear the Updates now and on every change; returns a stop. */
  watch(listener: (updates: Updates) => void) {
    this.listeners.add(listener)
    listener(this.updates)
    return () => void this.listeners.delete(listener)
  }

  /** On a schedule: look and fetch, if background downloads are on. */
  async tick() {
    if (this.automatic) await this.check()
  }

  /** Look for a newer version now, and fetch it if there is one. */
  async check() {
    const busy = ["checking", "downloading", "ready", "installing"]
    if (busy.includes(this.state.kind) || this.installFailed()) return
    this.change({ kind: "checking" })
    let fetching: string | undefined
    try {
      const found = await this.source.check()
      if (!found) {
        this.change({ kind: "current", checkedAt: this.now() })
        return
      }
      const { version } = found
      fetching = version
      this.change({ kind: "downloading", version, percent: 0 })
      await this.source.download((percent) =>
        this.change({ kind: "downloading", version, percent })
      )
      this.change({ kind: "ready", version, notes: `${RELEASES}/v${version}` })
    } catch {
      this.change(
        fetching
          ? { kind: "failed", during: "download", version: fetching }
          : { kind: "failed", during: "check" }
      )
    }
  }

  /** Turn background downloads on or off; on, it looks at once. */
  async setAutomatic(automatic: boolean) {
    this.automatic = automatic
    this.store.write(automatic)
    this.emit()
    if (automatic) await this.check()
  }

  /**
   * Install the fetched version and open on it; whether it began. Says it
   * is installing at once, since the install can take a minute, and a
   * second restart meanwhile does nothing. If it fails, says why, and it
   * can be tried again.
   */
  restart() {
    const { state } = this
    if (state.kind !== "ready" && !this.installFailed()) return false
    if (this.holds() || !("version" in state) || !state.version) return false
    const { version } = state
    const failed = (reason: string) =>
      this.change({
        kind: "failed",
        during: "install",
        version,
        reason: reason.replace(/^(Error: )+/, ""),
      })
    this.change({ kind: "installing", version })
    try {
      this.source.install(failed)
    } catch (error) {
      failed(error instanceof Error ? error.message : String(error))
    }
    return true
  }

  /** Whether the fetched version's install failed: it stays fetched. */
  private installFailed() {
    return this.state.kind === "failed" && this.state.during === "install"
  }

  private change(state: UpdateState) {
    this.state = state
    this.emit()
  }

  private emit() {
    for (const listener of this.listeners) listener(this.updates)
  }
}
