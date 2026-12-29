// Desktop's main process (adr/0001, 0002): adopt the local Host or start
// one, hold the window to its origin, and load the Workbench from it; and,
// as a Client of that Host, tell the person when a Session needs them. It
// never runs a Session, and never stops the Host: quitting leaves it running
// for next time.
//
// For tests only (the `@desktop` Seam, apps/desktop/test/):
//   WORKBENCH_HOST_ENTRY    run this file as the Host instead of main.ts
//   WORKBENCH_HIDE_WINDOWS  "1": open windows hidden, with no Dock icon
//   WORKBENCH_UPDATE_FEED   a JSON file naming the version published, in
//                           place of GitHub Releases (local-updates.ts)
//   WORKBENCH_DESKTOP_VERSION  run as this version, as an installed one would
import { app, BrowserWindow } from "electron"
import { join } from "node:path"

import { codeVersion, stateDirFrom } from "@workbench/local-host"

import { pageAddresses } from "./browser/addresses.ts"
import { lendPages } from "./browser/bridge.ts"
import { lockPages } from "./browser/page-session.ts"
import { Pages } from "./browser/pages.ts"
import { githubUpdates } from "./github-updates.ts"
import { openLocalHost } from "./host.ts"
import { automaticStore, feedUpdates, noUpdates } from "./local-updates.ts"
import { lockTo } from "./lockdown.ts"
import { loginShellPath } from "./login-path.ts"
import { watchForAttention } from "./notifying.ts"
import { desktopPaths } from "./paths.ts"
import { DesktopUpdates, CHECK_EVERY_MS } from "./updates.ts"
import { lendUpdates } from "./updates-bridge.ts"

const PATHS = desktopPaths(app.isPackaged)
const STATE_DIR = stateDirFrom()
const HIDDEN = process.env.WORKBENCH_HIDE_WINDOWS === "1"
const UPDATE_FEED = process.env.WORKBENCH_UPDATE_FEED
// From source, any change to the code is a new Version, so a Host running
// older code is replaced rather than adopted.
const VERSION =
  process.env.WORKBENCH_DESKTOP_VERSION ??
  (app.isPackaged ? app.getVersion() : codeVersion())
// Centered vertically in the Workbench's 40px top bar on macOS.
const TRAFFIC_LIGHTS = { x: 14, y: 14 }
const CUSTOM_TITLE_BAR = process.platform === "darwin"

let window: BrowserWindow | undefined

// Electron's own data goes beside the State Dir, not in it: "Workbench
// Desktop" installed, "Workbench Dev Desktop" from source. The single
// instance lock is kept there, so each State Dir has its own Desktop.
if (!app.commandLine.hasSwitch("user-data-dir"))
  app.setPath("userData", `${STATE_DIR} Desktop`)

// One Desktop at a time on a State Dir, so two never start a Host each on one State Dir.
if (!app.requestSingleInstanceLock()) app.exit(0)
app.on("second-instance", () => {
  if (window?.isMinimized()) window.restore()
  window?.focus()
})

app.whenReady().then(async () => {
  if (HIDDEN) app.dock?.hide()
  const host = await openLocalHost({
    stateDir: STATE_DIR,
    version: VERSION,
    execPath: process.execPath,
    entry: PATHS.hostEntry,
    webDir: PATHS.webDir,
    nono: PATHS.nono,
    path: hostPath,
  })
  console.log(
    `${host.adopted ? "Adopted" : "Started"} the Host at ${host.origin} (pid ${host.pid})`
  )
  lockTo(host.origin)
  lockPages(host.origin)
  const watched: { client?: Awaited<ReturnType<typeof watchForAttention>> } = {}
  const updates = new DesktopUpdates({
    running: VERSION,
    source: UPDATE_FEED
      ? feedUpdates(UPDATE_FEED, VERSION, relaunch)
      : app.isPackaged
        ? githubUpdates()
        : noUpdates,
    store: automaticStore(join(app.getPath("userData"), "updates.json")),
    // A new version replaces the Host: not while an Agent works or asks.
    holds: () =>
      watched.client?.sessions.some((s) => s.status !== "idle") ?? true,
  })
  lendUpdates(host.origin, updates)
  window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    title: "Workbench",
    show: !HIDDEN,
    ...(CUSTOM_TITLE_BAR
      ? { titleBarStyle: "hidden", trafficLightPosition: TRAFFIC_LIGHTS }
      : {}),
    webPreferences: {
      preload: PATHS.preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      // A hidden window is still worked in by tests: don't throttle it.
      backgroundThrottling: !HIDDEN,
    },
  })
  const client = await watchForAttention({ window, ...host })
  watched.client = client
  const pages = new Pages(
    window,
    host.origin,
    pageAddresses(join(app.getPath("userData"), "browser-pages.json"))
  )
  lendPages(host.origin, pages)
  window.webContents.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) pages.hideAll()
  })
  client.subscribe(() => {
    if (client.status === "open") pages.keepOnly(client.sessions)
  })
  await client.lendBrowser(pages.ask)
  app.on("will-quit", () => void client.close())
  await window.loadURL(host.workbench)
  void updates.tick()
  setInterval(() => void updates.tick(), CHECK_EVERY_MS).unref()
}, fail)

app.on("window-all-closed", () => app.quit())

/**
 * The PATH a Host Desktop starts gets. Installed on macOS, Desktop is
 * opened from Finder or the Dock with launchd's PATH, so it asks the login
 * shell for the person's (login-path.ts). From source it was started from
 * a terminal and already has the shell's PATH, so it keeps its own: asking
 * again would only slow every `pnpm desktop` and `@desktop` Scenario.
 * Asked only when a Host is started; bounded at 5s, and it never fails.
 */
async function hostPath() {
  if (process.platform !== "darwin" || !app.isPackaged) return undefined
  return loginShellPath()
}

/** Quit, and open again: on the new version, once one is installed. */
function relaunch() {
  app.relaunch()
  app.quit()
}

function fail(error: unknown) {
  console.error("Desktop could not start:", error)
  app.exit(1)
}
