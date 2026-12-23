import { expect, test } from "vitest"

import { environment, PI_FLAGS, piArgs, piPaths } from "./launch.ts"

const skills = [
  { name: "tdd", path: "/state/skills/tdd/SKILL.md" },
  { name: "release", path: "/dev/tally/.agents/skills/release/SKILL.md" },
]

test("each of a Session's Skills reaches pi by --skill, with discovery off", () => {
  const args = piArgs("/pi/rpc-entry.js", undefined, undefined, [], skills)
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

test("pi's Claude Code keeps its login in pi's agent dir, not the person's", () => {
  const paths = piPaths("/state/pi")
  const env = environment(
    { HOME: "/home/me", CLAUDE_CONFIG_DIR: "/home/me/.claude" },
    paths
  )
  expect(env.CLAUDE_CONFIG_DIR).toBe("/state/pi/agent/claude-code")
})

test("the claude bridge reaches pi by -e, after the adapter's own extension", () => {
  const args = piArgs("/pi/rpc-entry.js", undefined, undefined, [
    "/bridge/index.ts",
  ])
  expect(args.slice(args.indexOf("/bridge/index.ts") - 1)).toEqual([
    "-e",
    "/bridge/index.ts",
  ])
})
