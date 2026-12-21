// @ts-check
// The Desktop Bridge's preload (adr/0002). Sandboxed, so CommonJS and no
// imports beyond electron's own. It exposes the bridge only when main says
// this frame is the Host's exact origin.
const { contextBridge, ipcRenderer } = require("electron")

if (ipcRenderer.sendSync("bridge:hello") === true) {
  /** @type {import("@workbench/desktop-bridge").DesktopBridge} */
  const bridge = {
    version: 1,
    showFolder: (path) => ipcRenderer.invoke("bridge:show-folder", path),
  }
  contextBridge.exposeInMainWorld("desktopBridge", bridge)
}
