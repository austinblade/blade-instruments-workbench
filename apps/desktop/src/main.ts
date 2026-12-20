// Desktop's main process (adr/0002): start a Host, hold the window to its
// origin, and load the Workbench from it. It never runs a Session.
import { app, BrowserWindow } from "electron"
import { fileURLToPath } from "node:url"

import { startHost, type StartedHost } from "./host.ts"
import { lockTo } from "./lockdown.ts"

const PRELOAD = fileURLToPath(new URL("./preload.cjs", import.meta.url))

let host: StartedHost | undefined

app.whenReady().then(async () => {
  host = await startHost()
  lockTo(host.origin)
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    title: "Workbench",
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })
  await window.loadURL(`${host.origin}/`)
}, fail)

app.on("window-all-closed", () => app.quit())
app.on("quit", () => host?.process.kill())

function fail(error: unknown) {
  console.error("Desktop could not start:", error)
  app.exit(1)
}
