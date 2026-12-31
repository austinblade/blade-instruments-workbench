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

test("a Credential is sent through a route of nono's, read from the Host's file", () => {
  const profile = renderProfile({
    policy,
    needs: { read: [], write: [] },
    tmp,
    env: { PATH: "/usr/bin" },
    guarded: [],
    platform: "darwin",
    credentials: [
      {
        origin: "https://api.anthropic.com",
        env: "CLAUDE_CODE_OAUTH_TOKEN",
        baseUrlEnv: "ANTHROPIC_BASE_URL",
        file: "/state/pi/credentials/claude-code",
        header: { name: "Authorization", value: "Bearer {}" },
        standIn: "sk-ant-oat01-{}",
      },
    ],
  })
  expect(profile.network).toEqual({
    allow_domain: ["api.anthropic.com", "registry.npmjs.org"],
    open_port: [11434],
    credentials: ["anthropic"],
    custom_credentials: {
      anthropic: {
        upstream: "https://api.anthropic.com",
        credential_key: "file:///state/pi/credentials/claude-code",
        env_var: "CLAUDE_CODE_OAUTH_TOKEN",
        phantom_format: "sk-ant-oat01-{}",
        inject_header: "Authorization",
        credential_format: "Bearer {}",
      },
    },
  })
})

test("without a Credential, no route is written", () => {
  expect(render("darwin").network).not.toHaveProperty("custom_credentials")
})

test("the Keychain stays out of reach: nono's keychain groups are never excluded", () => {
  for (const platform of ["darwin", "linux"] as const)
    expect(render(platform).groups.exclude).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/keychain/)])
    )
})
