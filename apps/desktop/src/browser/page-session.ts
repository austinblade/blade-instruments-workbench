import { session, WebContentsView, type WebContents } from "electron"

import { isWebUrl, mayRequest, reachesHost } from "./rules.ts"

/** The Pages' own storage: sign-ins last, and never mix with the Workbench's. */
const PARTITION = "persist:workbench-browser"

const pageSession = () => session.fromPartition(PARTITION)

/** Whether `contents` is a Page's, not a window's of the Workbench. */
export const isPage = (contents: WebContents) =>
  contents.session === pageSession()

/**
 * Hold every Page to the web, away from the Host at `origin` (adr/0015): no
 * permissions, no downloads, and no request to the Host or to a file.
 */
export function lockPages(origin: string) {
  const pages = pageSession()
  pages.setPermissionRequestHandler((_contents, _permission, done) =>
    done(false)
  )
  pages.setPermissionCheckHandler(() => false)
  pages.on("will-download", (event) => event.preventDefault())
  pages.webRequest.onBeforeRequest((request, done) =>
    done({
      cancel: !mayRequest(
        request.url,
        origin,
        request.resourceType === "mainFrame"
      ),
    })
  )
}

/** A new Page: no preload, no Node, the sandbox, and its own storage. */
export function newPage(origin: string) {
  const view = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })
  const { webContents } = view
  const away = (url: string) => !isWebUrl(url) || reachesHost(url, origin)
  webContents.on("will-navigate", (event, url) => {
    if (away(url)) event.preventDefault()
  })
  webContents.on("will-redirect", (event, url, _inPlace, isMainFrame) => {
    if (isMainFrame && away(url)) event.preventDefault()
  })
  // A Page that asks to be kept can't hold the person, or the Agent, there.
  webContents.on("will-prevent-unload", (event) => event.preventDefault())
  // A window it opens is the same Page's: Desktop's windows are its own.
  webContents.setWindowOpenHandler(({ url }) => {
    if (!away(url)) void webContents.loadURL(url).catch(() => {})
    return { action: "deny" }
  })
  return view
}
