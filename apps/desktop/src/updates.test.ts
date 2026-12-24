import type { Updates } from "@workbench/desktop-bridge"
import { expect, test } from "vitest"

import type { UpdateSource } from "./update-source.ts"
import { DesktopUpdates } from "./updates.ts"

/** A source that finds `version` (or nothing) and records an install. */
function source(version?: string, fails: "check" | "download" | false = false) {
  const made = {
    installed: false,
    checks: 0,
    /** Fail the install under way, saying `reason`. */
    fail: (_reason: string) => {},
    check: async () => {
      made.checks++
      if (fails === "check") throw new Error("offline")
      return version ? { version } : undefined
    },
    download: async (progress: (percent: number) => void) => {
      progress(50)
      if (fails === "download") throw new Error("offline")
      progress(100)
    },
    install: (failed: (reason: string) => void) => {
      made.installed = true
      made.fail = failed
    },
  }
  return made satisfies UpdateSource
}

function updates(
  found: ReturnType<typeof source>,
  { automatic = true, holds = false } = {}
) {
  const kept = { automatic }
  const desktop = new DesktopUpdates({
    running: "0.1.0",
    source: found,
    store: {
      read: () => kept.automatic,
      write: (on) => void (kept.automatic = on),
    },
    holds: () => holds,
    now: () => 1000,
  })
  return { desktop, kept }
}

test("a newer version is fetched, then waits to be installed", async () => {
  const { desktop } = updates(source("0.1.1"))
  const heard: Updates["state"][] = []
  desktop.watch(({ state }) => heard.push(state))
  await desktop.tick()
  expect(heard.map((s) => s.kind)).toEqual([
    "current",
    "checking",
    "downloading",
    "downloading",
    "downloading",
    "ready",
  ])
  expect(desktop.updates.state).toEqual({
    kind: "ready",
    version: "0.1.1",
    notes:
      "https://github.com/austinblade/blade-instruments-workbench/releases/tag/v0.1.1",
  })
})

test("nothing newer says when it looked", async () => {
  const { desktop } = updates(source())
  await desktop.check()
  expect(desktop.updates.state).toEqual({ kind: "current", checkedAt: 1000 })
})

test("a failed check says so, and can be tried again", async () => {
  const found = source(undefined, "check")
  const { desktop } = updates(found)
  await desktop.check()
  expect(desktop.updates.state).toEqual({ kind: "failed", during: "check" })
  await desktop.check()
  expect(found.checks).toBe(2)
})

test("a failed download says which version, and can be tried again", async () => {
  const found = source("0.1.1", "download")
  const { desktop } = updates(found)
  await desktop.check()
  expect(desktop.updates.state).toEqual({
    kind: "failed",
    during: "download",
    version: "0.1.1",
  })
  await desktop.check()
  expect(found.checks).toBe(2)
})

test("with background downloads off, the schedule doesn't look", async () => {
  const found = source("0.1.1")
  const { desktop } = updates(found, { automatic: false })
  await desktop.tick()
  expect(found.checks).toBe(0)
  await desktop.check()
  expect(desktop.updates.state.kind).toBe("ready")
})

test("turning background downloads on is kept, and looks at once", async () => {
  const found = source("0.1.1")
  const { desktop, kept } = updates(found, { automatic: false })
  await desktop.setAutomatic(true)
  expect(kept.automatic).toBe(true)
  expect(desktop.updates.automatic).toBe(true)
  expect(found.checks).toBe(1)
  await desktop.setAutomatic(false)
  expect(kept.automatic).toBe(false)
})

test("once fetched, it doesn't look again", async () => {
  const found = source("0.1.1")
  const { desktop } = updates(found)
  await desktop.check()
  await desktop.check()
  expect(found.checks).toBe(1)
})

test("restart installs only what is fetched", async () => {
  const found = source("0.1.1")
  const { desktop } = updates(found)
  expect(desktop.restart()).toBe(false)
  await desktop.check()
  expect(desktop.restart()).toBe(true)
  expect(found.installed).toBe(true)
})

test("a Session whose Agent works or asks holds the restart", async () => {
  const found = source("0.1.1")
  const { desktop } = updates(found, { holds: true })
  await desktop.check()
  expect(desktop.restart()).toBe(false)
  expect(found.installed).toBe(false)
})

test("restarting says it is installing, and a second restart does nothing", async () => {
  const found = source("0.1.1")
  const { desktop } = updates(found)
  await desktop.check()
  expect(desktop.restart()).toBe(true)
  expect(desktop.updates.state).toEqual({
    kind: "installing",
    version: "0.1.1",
  })
  found.installed = false
  expect(desktop.restart()).toBe(false)
  expect(found.installed).toBe(false)
})

test("an install that fails says why, and can be tried again", async () => {
  const found = source("0.1.1")
  const { desktop } = updates(found)
  await desktop.check()
  desktop.restart()
  found.fail("Error: The command is disabled and cannot be executed")
  expect(desktop.updates.state).toEqual({
    kind: "failed",
    during: "install",
    version: "0.1.1",
    reason: "The command is disabled and cannot be executed",
  })
  found.installed = false
  expect(desktop.restart()).toBe(true)
  expect(found.installed).toBe(true)
  expect(desktop.updates.state.kind).toBe("installing")
})

test("an install that throws at once fails the same way", async () => {
  const found = source("0.1.1")
  found.install = () => {
    throw new Error("Not writable")
  }
  const { desktop } = updates(found)
  await desktop.check()
  expect(desktop.restart()).toBe(true)
  expect(desktop.updates.state).toMatchObject({
    kind: "failed",
    during: "install",
    reason: "Not writable",
  })
})

test("a check after an install failed doesn't forget the fetched version", async () => {
  const found = source("0.1.1")
  const { desktop } = updates(found)
  await desktop.check()
  desktop.restart()
  found.fail("nope")
  await desktop.check()
  expect(found.checks).toBe(1)
})
