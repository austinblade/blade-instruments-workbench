import { expect, test } from "vitest"

import { toolCacheEnv, toolCaches } from "./tool-caches.ts"

test("on macOS, pnpm's caches are in Library, named one by one", () => {
  expect(
    toolCaches({ home: "/Users/me", platform: "darwin", env: {} })
  ).toEqual([
    "/Users/me/Library/pnpm/store",
    "/Users/me/Library/Caches/pnpm",
    "/Users/me/.npm",
    "/Users/me/.cache/node/corepack",
  ])
})

test("on Linux, they follow XDG, and never take a cache folder whole", () => {
  const caches = toolCaches({
    home: "/home/me",
    platform: "linux",
    env: { XDG_CACHE_HOME: "/c", XDG_DATA_HOME: "/d" },
  })
  expect(caches).toEqual([
    "/d/pnpm/store",
    "/c/pnpm",
    "/home/me/.npm",
    "/home/me/.cache/node/corepack",
  ])
  expect(caches).not.toContain("/c")
})

test("on Linux, pnpm copies from its store rather than hard-linking", () => {
  expect(toolCacheEnv("linux")).toEqual({
    npm_config_package_import_method: "copy",
  })
  expect(toolCacheEnv("darwin")).toEqual({})
})
