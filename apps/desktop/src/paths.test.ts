import { expect, test } from "vitest"

import { desktopPaths } from "./paths.ts"

test("from source, the Host is the checkout's and serves its own Workbench", () => {
  const paths = desktopPaths(false, "/unused", {})
  expect(paths.hostEntry).toMatch(/apps\/host\/src\/main\.ts$/)
  expect(paths.preload).toMatch(/apps\/desktop\/src\/preload\.cjs$/)
  expect(paths.webDir).toBeUndefined()
  // The Host finds the nono `pnpm nono` fetched itself.
  expect(paths.nono).toBeUndefined()
})

test("packaged, the Host and the Workbench are the app's resources", () => {
  const paths = desktopPaths(true, "/App/Contents/Resources", {})
  expect(paths.hostEntry).toBe("/App/Contents/Resources/host/main.mjs")
  expect(paths.webDir).toBe("/App/Contents/Resources/web")
  expect(paths.nono).toBe("/App/Contents/Resources/nono/nono")
})

test("a test's Host stands in for either", () => {
  const env = { WORKBENCH_HOST_ENTRY: "/scripted-host.ts" }
  expect(desktopPaths(false, "/R", env).hostEntry).toBe("/scripted-host.ts")
  expect(desktopPaths(true, "/R", env).hostEntry).toBe("/scripted-host.ts")
})
