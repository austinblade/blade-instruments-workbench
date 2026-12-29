import { expect, test } from "vitest"

import { EVERY_AGENT_REACHES, projectPolicy } from "./project-policy.ts"

test("a linked Worktree may change its repository's git, but not its config or hooks", () => {
  const policy = projectPolicy({
    folder: "/dev/.worktrees/tally-rounding",
    commonDir: "/dev/tally/.git",
    instructions: ["/dev/AGENTS.md"],
    carvesOut: false,
  })
  expect(policy.changes).toEqual([
    { path: "/dev/.worktrees/tally-rounding", why: "folder" },
    { path: "/dev/tally/.git", why: "repository" },
  ])
  expect(policy.protects).toEqual([
    "/dev/tally/.git/config",
    "/dev/tally/.git/hooks",
  ])
  expect(policy.reads).toEqual([
    { path: "/dev/AGENTS.md", why: "instructions" },
  ])
})

test("a repository's own folder keeps its config and hooks only where the sandbox can carve them out", () => {
  const facts = {
    folder: "/dev/tally",
    commonDir: "/dev/tally/.git",
    instructions: [],
  }
  expect(projectPolicy({ ...facts, carvesOut: true }).protects).toEqual([
    "/dev/tally/.git/config",
    "/dev/tally/.git/hooks",
  ])
  expect(projectPolicy({ ...facts, carvesOut: false }).protects).toEqual([])
  expect(projectPolicy({ ...facts, carvesOut: true }).changes).toHaveLength(1)
})

test("a folder outside git changes only itself", () => {
  const policy = projectPolicy({
    folder: "/dev/notes",
    instructions: [],
    carvesOut: true,
  })
  expect(policy).toEqual({
    state: "sandboxed",
    changes: [{ path: "/dev/notes", why: "folder" }],
    protects: [],
    reads: [],
    reaches: EVERY_AGENT_REACHES,
  })
})

test("it reaches the Sites its Agent was started for, then npm's and GitHub's", () => {
  const policy = projectPolicy({
    folder: "/dev/tally",
    instructions: [],
    carvesOut: true,
    sites: [
      { host: "api.anthropic.com", for: "Anthropic" },
      { host: "localhost", port: 11434, for: "Local model" },
    ],
  })
  expect(policy.reaches).toEqual([
    { host: "api.anthropic.com", for: "Anthropic" },
    { host: "localhost", port: 11434, for: "Local model" },
    ...EVERY_AGENT_REACHES,
  ])
})

test("every Agent reaches npm's registry and GitHub, and nothing more", () => {
  expect(EVERY_AGENT_REACHES).toContainEqual({
    host: "registry.npmjs.org",
    for: "npm",
  })
  expect(EVERY_AGENT_REACHES).toContainEqual({
    host: "github.com",
    for: "GitHub",
  })
  expect(
    EVERY_AGENT_REACHES.every((site) => ["npm", "GitHub"].includes(site.for))
  ).toBe(true)
  expect(EVERY_AGENT_REACHES.every((site) => site.port === undefined)).toBe(
    true
  )
})

test("its tools' caches are changed beside the folder", () => {
  const policy = projectPolicy({
    folder: "/dev/tally",
    caches: ["/home/me/.npm"],
    instructions: [],
    carvesOut: true,
  })
  expect(policy.changes).toEqual([
    { path: "/dev/tally", why: "folder" },
    { path: "/home/me/.npm", why: "caches" },
  ])
})
