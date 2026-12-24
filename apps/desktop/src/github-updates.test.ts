import { EventEmitter } from "node:events"

import { expect, test, vi } from "vitest"

import { githubUpdates } from "./github-updates.ts"

// electron-updater reaches for Electron as it loads; these tests hand it a
// stand-in updater, so it is never asked.
vi.mock("electron-updater", () => ({ default: {} }))

class FakeUpdater extends EventEmitter {
  autoDownload = true
  autoInstallOnAppQuit = true
  allowPrerelease = true
  result: unknown = null
  installed: unknown[] = []
  checkForUpdates = async () => this.result
  downloadUpdate = async () => {
    this.emit("download-progress", { percent: 40 })
    this.emit("download-progress", { percent: 100.2 })
    return []
  }
  quitAndInstall = (...args: unknown[]) => void this.installed.push(args)
}

const source = (updater: FakeUpdater) =>
  githubUpdates(updater as unknown as Parameters<typeof githubUpdates>[0])

test("it neither fetches nor installs on its own, and skips prereleases", () => {
  const updater = new FakeUpdater()
  source(updater)
  expect(updater.autoDownload).toBe(false)
  expect(updater.autoInstallOnAppQuit).toBe(false)
  expect(updater.allowPrerelease).toBe(false)
})

test("a check says the newer version, or nothing when current", async () => {
  const updater = new FakeUpdater()
  const updates = source(updater)
  expect(await updates.check()).toBeUndefined()
  updater.result = {
    isUpdateAvailable: false,
    updateInfo: { version: "0.1.0" },
  }
  expect(await updates.check()).toBeUndefined()
  updater.result = { isUpdateAvailable: true, updateInfo: { version: "0.2.0" } }
  expect(await updates.check()).toEqual({ version: "0.2.0" })
})

test("a download reports its progress from 0 to 100, then stops listening", async () => {
  const updater = new FakeUpdater()
  const seen: number[] = []
  await source(updater).download((percent) => seen.push(percent))
  expect(seen).toEqual([40, 100, 100])
  expect(updater.listenerCount("download-progress")).toBe(0)
})

test("installing quits, installs and opens again", () => {
  const updater = new FakeUpdater()
  source(updater).install(() => {})
  expect(updater.installed).toEqual([[false, true]])
})

test("an install's error is reported once, then no longer heard", () => {
  const updater = new FakeUpdater()
  const reasons: string[] = []
  source(updater).install((reason) => reasons.push(reason))
  updater.emit("error", new Error("The command is disabled"))
  expect(reasons).toEqual(["The command is disabled"])
  expect(updater.listenerCount("error")).toBe(0)
})

test("an install that throws is reported too", () => {
  const updater = new FakeUpdater()
  updater.quitAndInstall = () => {
    throw new Error("Not writable")
  }
  const reasons: string[] = []
  source(updater).install((reason) => reasons.push(reason))
  expect(reasons).toEqual(["Not writable"])
  expect(updater.listenerCount("error")).toBe(0)
})
