import electronUpdater, { type AppUpdater } from "electron-updater"

import type { UpdateSource } from "./update-source.ts"

/*
 * Desktop's updates from GitHub Releases (adr/0011), through
 * electron-updater. It reads the feed electron-builder wrote into the app
 * (app-update.yml) and, on macOS, installs from a release's ZIP. Nothing
 * happens on its own: it fetches only when asked, and installs only when
 * the person chooses to restart, never on quit.
 */
export function githubUpdates(
  updater: AppUpdater = electronUpdater.autoUpdater
): UpdateSource {
  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
  updater.allowPrerelease = false
  return {
    async check() {
      // Null when there is nothing to update, as when run from source.
      const result = await updater.checkForUpdates()
      return result?.isUpdateAvailable
        ? { version: result.updateInfo.version }
        : undefined
    },
    async download(onProgress) {
      const progress = ({ percent }: { percent: number }) =>
        onProgress(Math.max(0, Math.min(100, percent)))
      updater.on("download-progress", progress)
      try {
        await updater.downloadUpdate()
        onProgress(100)
      } finally {
        updater.off("download-progress", progress)
      }
    },
    install(failed) {
      // On macOS the install happens after this returns: Squirrel fetches
      // the ZIP from electron-updater's local proxy, checks it and only
      // then quits. What stops it arrives as an `error`, so hear the first.
      const heard = (error: Error) => {
        updater.off("error", heard)
        failed(error.message)
      }
      updater.on("error", heard)
      try {
        // Not silent, and open again once installed.
        updater.quitAndInstall(false, true)
      } catch (error) {
        heard(error instanceof Error ? error : new Error(String(error)))
      }
    },
  }
}
