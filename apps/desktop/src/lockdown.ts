import { app, ipcMain, session, shell, type IpcMainEvent } from "electron"

import { isPage } from "./browser/page-session.ts"
import { folderToShow, fromHost, offOrigin as off } from "./bridge-asks.ts"

/**
 * Hold every window to the Host's exact origin (adr/0002): no navigation or
 * redirect away from it, no popups, no permissions. An http(s) page it
 * would navigate to or open, like a provider's sign-in page, opens in the
 * person's own browser instead. And answer the preload's question, whether this
 * frame is the Host, before it exposes the Desktop Bridge; and the
 * bridge's asks, only from the Host.
 */
export function lockTo(origin: string) {
  const openInBrowser = (url: string) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
  }
  const offOrigin = (url: string) => off(url, origin)
  session.defaultSession.setPermissionRequestHandler((_wc, _p, done) =>
    done(false)
  )
  app.on("web-contents-created", (_event, contents) => {
    // The Browser's Pages have rules of their own (browser/page-session.ts).
    if (isPage(contents)) return
    contents.on("will-navigate", (event, url) => {
      if (!offOrigin(url)) return
      event.preventDefault()
      openInBrowser(url)
    })
    contents.on("will-redirect", (event, url) => {
      if (offOrigin(url)) event.preventDefault()
    })
    contents.setWindowOpenHandler(({ url }) => {
      openInBrowser(url)
      return { action: "deny" }
    })
  })
  ipcMain.on("bridge:hello", (event: IpcMainEvent) => {
    event.returnValue = fromHost(event, origin)
  })
  ipcMain.handle("bridge:show-folder", async (event, path: unknown) => {
    const folder = folderToShow(event, origin, path)
    if (folder) await shell.openPath(folder)
  })
}
