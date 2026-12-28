// @ts-check
// The Desktop Bridge's preload (adr/0002). Sandboxed, so CommonJS and no
// imports beyond electron's own. It exposes the bridge only when main says
// this frame is the Host's exact origin.
const { contextBridge, ipcRenderer } = require("electron")

if (ipcRenderer.sendSync("bridge:hello") === true) {
  /** @typedef {import("@workbench/desktop-bridge").Updates} Updates */
  /** @type {Set<(updates: Updates) => void>} */
  const listeners = new Set()
  /** @type {Updates | undefined} */
  let last
  ipcRenderer.on("bridge:updates", (_event, /** @type {Updates} */ now) => {
    last = now
    for (const listener of listeners) listener(now)
  })

  /** @typedef {import("@workbench/desktop-bridge").PageState} PageState */
  /** Who hears each Session's Page, by the Session's id.
   * @type {Map<string, Set<(state: PageState | undefined) => void>>} */
  const pages = new Map()
  ipcRenderer.on(
    "bridge:page",
    (_event, /** @type {string} */ id, /** @type {PageState} */ state) => {
      for (const listener of pages.get(id) ?? []) listener(state)
    }
  )

  /** @type {import("@workbench/desktop-bridge").DesktopBridge} */
  const bridge = {
    version: 1,
    showFolder: (path) => ipcRenderer.invoke("bridge:show-folder", path),
    browser: {
      show: (id, bounds) => ipcRenderer.invoke("bridge:page-show", id, bounds),
      hide: (id) => ipcRenderer.invoke("bridge:page-hide", id),
      open: (id, url) => ipcRenderer.invoke("bridge:page-open", id, url),
      go: (id, to) => ipcRenderer.invoke("bridge:page-go", id, to),
      pick: (id) => ipcRenderer.invoke("bridge:page-pick", id),
      watch: (id, listener) => {
        const watching = pages.get(id) ?? new Set()
        pages.set(id, watching.add(listener))
        // Asked again for each: the answer is where the Page is now.
        void ipcRenderer.invoke("bridge:page-watch", id)
        return () => {
          watching.delete(listener)
          if (watching.size) return
          pages.delete(id)
          void ipcRenderer.invoke("bridge:page-unwatch", id)
        }
      },
    },
    updates: {
      watch: (listener) => {
        listeners.add(listener)
        if (last) listener(last)
        else if (listeners.size === 1)
          void ipcRenderer.invoke("bridge:updates-watch")
        return () => void listeners.delete(listener)
      },
      check: () => ipcRenderer.invoke("bridge:updates-check"),
      setAutomatic: (on) => ipcRenderer.invoke("bridge:updates-automatic", on),
      restart: () => ipcRenderer.invoke("bridge:updates-restart"),
    },
  }
  contextBridge.exposeInMainWorld("desktopBridge", bridge)
}
