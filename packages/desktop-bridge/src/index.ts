// What Desktop lends the Workbench through its preload (adr/0002). The
// preload exposes it only to the Host's exact origin, so in a plain browser
// it is absent and the Views that need it are not offered.
//
// Each ability (pickers, notifications, the badge, the browser view)
// arrives with the Feature that needs it.

/** Where Desktop is with a newer version of itself: its Update. */
export type UpdateState =
  /** Nothing newer, as of `checkedAt` (ms since the epoch) if it looked. */
  | { readonly kind: "current"; readonly checkedAt?: number }
  | { readonly kind: "checking" }
  /** Fetching `version`, `percent` of the way. */
  | {
      readonly kind: "downloading"
      readonly version: string
      readonly percent: number
    }
  /** `version` is fetched and installs when Desktop restarts. */
  | { readonly kind: "ready"; readonly version: string; readonly notes: string }
  /**
   * Restarting onto `version`: Desktop quits and opens again on its own
   * once it is installed, which can take a minute.
   */
  | { readonly kind: "installing"; readonly version: string }
  /**
   * The last check failed, or the download or install of `version` did. A
   * Desktop that doesn't say which (older than this) leaves both undefined.
   * `reason` is what the install's failure said, for a bug report.
   */
  | {
      readonly kind: "failed"
      readonly during?: "check" | "download" | "install"
      readonly version?: string
      readonly reason?: string
    }

/** Desktop's Updates, as the Workbench shows them in Settings. */
export type Updates = {
  /** The version of Desktop running now. */
  readonly running: string
  readonly state: UpdateState
  /** Whether new versions download in the background on their own. */
  readonly automatic: boolean
}

/** Where a Session's Page is, as Desktop's Browser says. */
export type PageState = {
  readonly url: string
  readonly title: string
  readonly loading: boolean
  readonly canGoBack: boolean
  readonly canGoForward: boolean
  /** Why it couldn't be loaded, if it couldn't. */
  readonly error?: string
}

/** A part of the window, in CSS pixels. */
export type PageBounds = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** An element the person picked on a Page. */
export type PickedOnPage = {
  readonly url: string
  readonly selector: string
  readonly html: string
  readonly truncated: boolean
  readonly styles: Readonly<Record<string, string>>
  readonly size: { readonly width: number; readonly height: number }
  /** A PNG of it, base64, if it was on screen. */
  readonly picture?: string
}

/**
 * Desktop's Browser (adr/0015): one Page for each Session, by the Session's
 * id, drawn above the whole Workbench where it says.
 */
export type BrowserPages = {
  show(sessionId: string, bounds: PageBounds): Promise<void>
  hide(sessionId: string): Promise<void>
  /** Open an http(s) address on the Session's Page. */
  open(sessionId: string, url: string): Promise<void>
  go(sessionId: string, to: "back" | "forward" | "reload"): Promise<void>
  /** Hear where it is now and on every change; returns a stop. */
  watch(
    sessionId: string,
    listener: (state: PageState | undefined) => void
  ): () => void
  /** The element the person picks next; undefined if they don't. */
  pick(sessionId: string): Promise<PickedOnPage | undefined>
}

/** The abilities Desktop lends. `version` says which surface this is. */
export type DesktopBridge = {
  readonly version: 1
  /**
   * Show a folder on this machine in the system's file manager: the Finder
   * on a Mac. `path` is absolute; anything but a folder is ignored.
   */
  showFolder(path: string): Promise<void>
  /** Desktop's Browser: each Session's Page. */
  readonly browser: BrowserPages
  /** Desktop's Updates: watch them, check, and restart onto one. */
  readonly updates: {
    /** Hear Desktop's Updates now and on every change; returns a stop. */
    watch(listener: (updates: Updates) => void): () => void
    /** Look for a newer version now, and fetch it if there is one. */
    check(): Promise<void>
    /** Turn background downloads on or off; kept across restarts. */
    setAutomatic(on: boolean): Promise<void>
    /**
     * Quit and open again on the fetched version, if one is ready or its
     * install failed; ignored while one installs.
     */
    restart(): Promise<void>
  }
}

/** The global the preload exposes the bridge under. */
export const BRIDGE_GLOBAL = "desktopBridge"
