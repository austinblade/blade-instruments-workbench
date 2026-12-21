import { expect, test } from "vitest"

import { PI_FLAGS, piArgs } from "./launch.ts"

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
