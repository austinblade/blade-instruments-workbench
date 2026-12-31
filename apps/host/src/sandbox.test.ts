import { projectPolicy } from "@workbench/sandbox"
import { expect, test } from "vitest"

import { nonoPolicy } from "./sandbox.ts"

/*
 * The Policy as nono is given it (adr/0017): the same Sites the Session
 * lists, as hosts for its proxy and ports on this machine.
 */

const policy = projectPolicy({
  folder: "/dev/tally",
  instructions: [],
  carvesOut: true,
  sites: [
    { host: "api.anthropic.com", for: "Anthropic" },
    { host: "platform.claude.com", for: "Anthropic" },
    { host: "github.com", for: "GitHub Copilot" },
    { host: "localhost", port: 11434, for: "Local model" },
  ],
})

test("each Site off this machine is a host for nono's proxy, once", () => {
  const { hosts } = nonoPolicy(policy).network
  expect(hosts).toContain("api.anthropic.com")
  expect(hosts).toContain("platform.claude.com")
  expect(hosts).toContain("registry.npmjs.org")
  expect(hosts.filter((host) => host === "github.com")).toHaveLength(1)
  expect(hosts).not.toContain("localhost")
})

test("a Site on this machine is a port nono opens", () => {
  expect(nonoPolicy(policy).network.ports).toEqual([11434])
})

test("a Site elsewhere with a port is still reached through the proxy, by its host", () => {
  const { network } = nonoPolicy(
    projectPolicy({
      folder: "/dev/tally",
      instructions: [],
      carvesOut: true,
      sites: [{ host: "studio.local", port: 11434, for: "Local model" }],
    })
  )
  expect(network.hosts).toContain("studio.local")
  expect(network.ports).toEqual([])
})

test("a Site reached with a stand-in isn't a host for nono's proxy: its route is the way there", () => {
  const { hosts } = nonoPolicy(
    projectPolicy({
      folder: "/dev/tally",
      instructions: [],
      carvesOut: true,
      sites: [{ host: "api.anthropic.com", for: "Claude Code", standIn: true }],
    })
  ).network
  expect(hosts).not.toContain("api.anthropic.com")
})

test("a host another Site reaches without a stand-in is still the proxy's", () => {
  const { hosts } = nonoPolicy(
    projectPolicy({
      folder: "/dev/tally",
      instructions: [],
      carvesOut: true,
      sites: [
        { host: "api.anthropic.com", for: "Claude Code", standIn: true },
        { host: "api.anthropic.com", for: "Anthropic" },
      ],
    })
  ).network
  expect(hosts).toContain("api.anthropic.com")
})
