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

  /** @type {import("@workbench/desktop-bridge").DesktopBridge} */
  const bridge = {
    version: 1,
    showFolder: (path) => ipcRenderer.invoke("bridge:show-folder", path),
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
