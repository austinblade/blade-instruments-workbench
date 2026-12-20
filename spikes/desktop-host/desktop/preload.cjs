// Sandboxed preload (CommonJS: a sandboxed preload cannot be ESM).
// The bridge is exposed only if main confirms this frame is the Host's origin;
// main re-checks the sender's origin on every call regardless.
const { contextBridge, ipcRenderer } = require("electron")

if (ipcRenderer.sendSync("bridge:hello") === true) {
  /** @type {import("../web/src/bridge").DesktopBridge} */
  const bridge = {
    version: 1,
    hostToken: () => ipcRenderer.invoke("bridge:hostToken"),
    pickDirectory: () => ipcRenderer.invoke("bridge:pickDirectory"),
    notify: (title) => ipcRenderer.invoke("bridge:notify", String(title)),
  }
  contextBridge.exposeInMainWorld("desktopBridge", bridge)
}

// Test mode only: a raw invoke on EVERY origin, so the verifier can prove main
// refuses IPC from a foreign origin even if a preload bug exposed it.
if (process.argv.includes("--spike-test")) {
  contextBridge.exposeInMainWorld("__spikeRawInvoke", (channel, ...args) => ipcRenderer.invoke(channel, ...args))
}
