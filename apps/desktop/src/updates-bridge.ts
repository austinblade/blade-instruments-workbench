import { ipcMain, type WebContents } from "electron"

import { fromHost } from "./bridge-asks.ts"
import type { DesktopUpdates } from "./updates.ts"

/**
 * Lend the Workbench Desktop's Updates through the Desktop Bridge
 * (adr/0002): only to the Host's page at `origin`. A page that watches
 * hears every change on `bridge:updates` until it goes.
 */
export function lendUpdates(origin: string, updates: DesktopUpdates) {
  const watching = new Map<number, () => void>()
  const unwatch = (contents: WebContents) => {
    watching.get(contents.id)?.()
    watching.delete(contents.id)
  }
  ipcMain.handle("bridge:updates-watch", (event) => {
    if (!fromHost(event, origin)) return
    const contents = event.sender
    if (!watching.has(contents.id))
      contents.once("destroyed", () => unwatch(contents))
    unwatch(contents)
    watching.set(
      contents.id,
      updates.watch((now) => {
        if (!contents.isDestroyed()) contents.send("bridge:updates", now)
      })
    )
  })
  ipcMain.handle("bridge:updates-check", async (event) => {
    if (fromHost(event, origin)) await updates.check()
  })
  ipcMain.handle("bridge:updates-automatic", async (event, on: unknown) => {
    if (fromHost(event, origin) && typeof on === "boolean")
      await updates.setAutomatic(on)
  })
  ipcMain.handle("bridge:updates-restart", (event) => {
    if (fromHost(event, origin)) updates.restart()
  })
}
