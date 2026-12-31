import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { expect, test } from "vitest"

import {
  credentialsOf,
  environment,
  PI_FLAGS,
  piArgs,
  piPaths,
  runtimePaths,
} from "./launch.ts"

const skills = [
  { name: "tdd", path: "/state/skills/tdd/SKILL.md" },
  { name: "release", path: "/dev/tally/.agents/skills/release/SKILL.md" },
]

test("each of a Session's Skills reaches pi by --skill, with discovery off", () => {
  const args = piArgs("/pi/rpc-entry.js", { skills })
  expect(args).toEqual(expect.arrayContaining([...PI_FLAGS]))
  expect(args).toContain("--no-skills")
  const given = args.flatMap((arg, at) =>
    arg === "--skill" ? [args[at + 1]] : []
  )
  expect(given).toEqual(skills.map((skill) => skill.path))
})

test("a Session with no Skills passes pi none", () => {
  expect(piArgs("/pi/rpc-entry.js")).not.toContain("--skill")
})

const after = (args: string[], flag: string) =>
  args.flatMap((arg, at) => (arg === flag ? [args[at + 1]] : []))

const reviewer = { name: "reviewer", instructions: "Review; change nothing." }

test("a Named Agent's instructions reach pi appended to its system prompt", () => {
  const args = piArgs("/pi/rpc-entry.js", { agent: reviewer })
  expect(after(args, "--append-system-prompt")).toEqual([reviewer.instructions])
  expect(args).not.toContain("--tools")
})

test("a Named Agent's Tool Kinds allow only pi's built-ins of those kinds, and the Host's Agent Tools", () => {
  const args = piArgs("/pi/rpc-entry.js", {
    agent: { ...reviewer, tools: ["read", "search"] },
    agentTools: ["view_file"],
  })
  expect(after(args, "--tools")).toEqual(["read,grep,find,ls,view_file"])
})

test("a Named Agent that may change files and run commands gets edit, write and bash", () => {
  const args = piArgs("/pi/rpc-entry.js", {
    agent: { ...reviewer, tools: ["change", "command"] },
  })
  expect(after(args, "--tools")).toEqual(["edit,write,bash"])
})

test("a Named Agent with no Tool Kinds keeps only Extension tools", () => {
  const args = piArgs("/pi/rpc-entry.js", { agent: { ...reviewer, tools: [] } })
  expect(args).toContain("--no-builtin-tools")
  expect(args).not.toContain("--tools")
})

test("the Default Agent passes pi no instructions and no tool limits", () => {
  const args = piArgs("/pi/rpc-entry.js")
  expect(args).not.toContain("--append-system-prompt")
  expect(args).not.toContain("--tools")
})

test("pi's Claude Code keeps its login in pi's agent dir, not the person's", () => {
  const paths = piPaths("/state/pi")
  const env = environment(
    { HOME: "/home/me", CLAUDE_CONFIG_DIR: "/home/me/.claude" },
    paths
  )
  expect(env.CLAUDE_CONFIG_DIR).toBe("/state/pi/agent/claude-code")
})

test("the claude bridge reaches pi by -e, after the adapter's own extension", () => {
  const args = piArgs("/pi/rpc-entry.js", {
    extensions: ["/bridge/index.ts"],
  })
  expect(args.slice(args.indexOf("/bridge/index.ts") - 1)).toEqual([
    "-e",
    "/bridge/index.ts",
  ])
})

test("a pi child with Claude Code is given its kept token as a Credential, and never in its environment", () => {
  const paths = piPaths(mkdtempSync(join(tmpdir(), "workbench-launch-")))
  expect(credentialsOf(paths, "/bin/claude")).toEqual([])
  mkdirSync(paths.credentialsDir, { recursive: true })
  writeFileSync(join(paths.credentialsDir, "claude-code"), "sk-ant-oat01-x")
  expect(credentialsOf(paths, "/bin/claude")).toMatchObject([
    { env: "CLAUDE_CODE_OAUTH_TOKEN", origin: "https://api.anthropic.com" },
  ])
  expect(credentialsOf(paths, null)).toEqual([])
  expect(
    JSON.stringify(environment({ HOME: "/home/me" }, paths))
  ).not.toContain("sk-ant-oat01-x")
  rmSync(dirname(paths.agentDir), { recursive: true, force: true })
})

test("pi's credentials live beside its agent dir, not in it", () => {
  const paths = piPaths("/state/pi")
  expect(paths.credentialsDir).toBe("/state/pi/credentials")
  expect(
    runtimePaths({
      node: "/usr/bin/node",
      entry: "/pi/rpc-entry.js",
      skills: [],
      paths,
      claude: null,
    }).write
  ).not.toContain(paths.credentialsDir)
})
