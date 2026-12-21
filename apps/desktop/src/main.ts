// Desktop's main process (adr/0001, 0002): adopt the local Host or start
// one, hold the window to its origin, and load the Workbench from it; and,
// as a Client of that Host, tell the person when a Session needs them. It
// never runs a Session, and never stops the Host: quitting leaves it running
// for next time.
//
// For tests only (the `@desktop` Seam, apps/desktop/test/):
//   WORKBENCH_HOST_ENTRY    run this file as the Host instead of main.ts
//   WORKBENCH_HIDE_WINDOWS  "1": open windows hidden, with no Dock icon
import { app, BrowserWindow } from "electron"
import { fileURLToPath } from "node:url"

import { codeVersion, stateDirFrom } from "@workbench/local-host"

import { openLocalHost } from "./host.ts"
import { lockTo } from "./lockdown.ts"
import { watchForAttention } from "./notifying.ts"

const PRELOAD = fileURLToPath(new URL("./preload.cjs", import.meta.url))
const HOST_ENTRY =
  process.env.WORKBENCH_HOST_ENTRY ??
  fileURLToPath(new URL("../../host/src/main.ts", import.meta.url))
const HIDDEN = process.env.WORKBENCH_HIDE_WINDOWS === "1"
// Centered vertically in the Workbench's 40px top bar on macOS.
const TRAFFIC_LIGHTS = { x: 14, y: 14 }
const CUSTOM_TITLE_BAR = process.platform === "darwin"

let window: BrowserWindow | undefined

// One Desktop at a time, so two never start a Host each on one State Dir.
if (!app.requestSingleInstanceLock()) app.exit(0)
app.on("second-instance", () => {
  if (window?.isMinimized()) window.restore()
  window?.focus()
})

app.whenReady().then(async () => {
  if (HIDDEN) app.dock?.hide()
  const host = await openLocalHost({
    stateDir: stateDirFrom(),
    // From source, any change to the code is a new Version, so a Host
    // running older code is replaced rather than adopted.
    version: app.isPackaged ? app.getVersion() : codeVersion(),
    execPath: process.execPath,
    entry: HOST_ENTRY,
  })
  console.log(
    `${host.adopted ? "Adopted" : "Started"} the Host at ${host.origin} (pid ${host.pid})`
  )
  lockTo(host.origin)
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
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      // A hidden window is still worked in by tests: don't throttle it.
      backgroundThrottling: !HIDDEN,
    },
  })
  const watching = await watchForAttention({ window, ...host })
  app.on("will-quit", () => void watching.close())
  await window.loadURL(host.workbench)
}, fail)

app.on("window-all-closed", () => app.quit())

function fail(error: unknown) {
  console.error("Desktop could not start:", error)
  app.exit(1)
}
