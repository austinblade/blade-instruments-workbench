import { BRIDGE_GLOBAL, type UpdateState } from "@workbench/desktop-bridge"
import type { HostClient } from "@workbench/host-client"
import { afterEach, expect, test } from "vitest"
import { render } from "vitest-browser-react"

import { HostProvider } from "@/modules/connection"

import { GeneralSection } from "./general"

/* General's word on a failed Update: which step failed, and what next. */

const host = {
  sessions: [],
  subscribe: () => () => {},
  suggesting: async () => true,
  setSuggesting: async () => {},
  naming: async () => true,
  setNaming: async () => {},
} as unknown as HostClient

async function generalWith(state: UpdateState) {
  Object.assign(globalThis, {
    [BRIDGE_GLOBAL]: {
      version: 1,
      updates: {
        watch: (listener: (updates: unknown) => void) => {
          listener({ running: "0.1.0", state, automatic: true })
          return () => {}
        },
      },
    },
  })
  return render(
    <HostProvider client={host}>
      <GeneralSection />
    </HostProvider>
  )
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>)[BRIDGE_GLOBAL]
})

test.each([
  [
    { kind: "failed", during: "check" },
    "Couldn’t check for updates. Check your connection, then check for updates again.",
  ],
  [
    { kind: "failed", during: "download", version: "0.1.1" },
    "Couldn’t download 0.1.1. Check your connection, then check for updates again.",
  ],
  [
    { kind: "failed" },
    "Couldn’t get the update. Check your connection, then check for updates again.",
  ],
] as const)("a failed Update says what failed: %o", async (state, says) => {
  const screen = await generalWith(state)
  await expect.element(screen.getByRole("status")).toHaveTextContent(says)
  await expect
    .element(screen.getByRole("button", { name: "Check for updates" }))
    .toBeEnabled()
})
