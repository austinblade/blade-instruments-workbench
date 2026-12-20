import { app, ipcMain, session, shell, type IpcMainEvent } from "electron"

/**
 * Hold every window to the Host's exact origin (adr/0002): no navigation or
 * redirect away from it, no popups, no permissions. An http(s) page it
 * would navigate to or open, like a provider's sign-in page, opens in the
 * person's own browser instead. And answer the preload's question, whether this
 * frame is the Host, before it exposes the Desktop Bridge.
 */
export function lockTo(origin: string) {
  const openInBrowser = (url: string) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
  }
  const offOrigin = (url: string) => {
    try {
      return new URL(url).origin !== origin
    } catch {
      return true
    }
  }
  session.defaultSession.setPermissionRequestHandler((_wc, _p, done) =>
    done(false)
  )
  app.on("web-contents-created", (_event, contents) => {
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
    const frame = event.senderFrame
    event.returnValue =
      frame !== null &&
      frame === event.sender.mainFrame &&
      !offOrigin(frame.url)
  })
}
