import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, expect, test } from "vitest"

import { renderProfile, type NonoPolicy } from "./profile.ts"

/*
 * The network a start's nono profile allows (adr/0017): only the Sites its
 * Policy names, through nono's proxy, and no names looked up.
 */

const tmp = realpathSync(mkdtempSync(join(tmpdir(), "nono-profile-")))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

const policy: NonoPolicy = {
  changes: [tmp],
  readOnly: [],
  reads: [],
  network: {
    hosts: ["api.anthropic.com", "registry.npmjs.org"],
    ports: [11434],
  },
}

const render = (platform: NodeJS.Platform) =>
  renderProfile({
    policy,
    needs: { read: [], write: [] },
    tmp,
    env: { PATH: "/usr/bin" },
    guarded: [],
    platform,
  })

const DNS_RULES = [
  '(deny network-outbound (path "/private/var/run/mDNSResponder"))',
  '(deny network-outbound (path "/var/run/mDNSResponder"))',
]

test("its hosts go through nono's proxy, and its ports are opened on this machine", () => {
  for (const platform of ["darwin", "linux"] as const)
    expect(render(platform).network).toEqual({
      allow_domain: ["api.anthropic.com", "registry.npmjs.org"],
      open_port: [11434],
    })
})

test("on macOS, names can't be looked up", () => {
  expect(render("darwin").unsafe_macos_seatbelt_rules).toEqual(
    expect.arrayContaining(DNS_RULES)
  )
})

test("on Linux, no Seatbelt rules are written: seccomp already refuses lookups", () => {
  expect(render("linux").unsafe_macos_seatbelt_rules).toBeUndefined()
})
