import type { ElectronApplication } from "playwright"

/*
 * What Desktop meets of the system and the person, stood in for in a
 * `@desktop` Scenario (world.ts reads it back).
 */

/**
 * Stand in, in Desktop's main process, for the person's browser, the
 * system's notifications, Dock and windows in front, and its relaunch.
 */
export async function standInForTheSystem(
  desktop: ElectronApplication,
  relaunchMark: string
) {
  // The person's own browser: Desktop hands it pages through shell.
  // And the system's: what it notifies, its Dock's badge, and whether a
  // window of Desktop's is in front (windows open hidden, so never).
  // And the system's relaunch, which would open Desktop again out of
  // Playwright's reach: it marks that it was asked, and the World opens it.
  await desktop.evaluate(
    ({ app, dialog, shell, BrowserWindow, Notification }, relaunchMark) => {
      app.relaunch = () =>
        process.getBuiltinModule("node:fs").writeFileSync(relaunchMark, "")
      const opened: string[] = []
      const shown: string[] = []
      const system = {
        notified: [] as Electron.Notification[],
        badge: 0,
        boxes: 0,
      }
      dialog.showMessageBox = async () => {
        system.boxes++
        return { response: 0, checkboxChecked: false }
      }
      const front = { inFront: false, broughtForward: false }
      Object.assign(globalThis, {
        openedExternally: opened,
        shownFolders: shown,
        system,
        front,
      })
      shell.openExternal = async (url: string) => {
        opened.push(url)
      }
      shell.openPath = async (path: string) => {
        shown.push(path)
        return ""
      }
      Notification.prototype.show = function (this: Electron.Notification) {
        system.notified.push(this)
      }
      app.setBadgeCount = (count?: number) => {
        system.badge = count ?? 0
        return true
      }
      BrowserWindow.getFocusedWindow = () =>
        front.inFront ? (BrowserWindow.getAllWindows()[0] ?? null) : null
      BrowserWindow.prototype.show = function () {
        front.broughtForward = true
      }
      BrowserWindow.prototype.focus = function () {
        front.broughtForward = true
      }
    },
    relaunchMark
  )
}
