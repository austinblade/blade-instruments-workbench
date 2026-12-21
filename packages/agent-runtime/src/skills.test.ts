import { expect, test } from "vitest"

import { skillNamed } from "./skills.ts"

const skills = [{ name: "tdd" }, { name: "code-review" }]

test("a Prompt that starts with /name asks for that Skill, with the rest", () => {
  expect(skillNamed("/tdd add a --json flag", skills)).toEqual({
    skill: "tdd",
    rest: "add a --json flag",
  })
})

test("/name alone names the Skill with nothing more", () => {
  expect(skillNamed("/code-review", skills)).toEqual({
    skill: "code-review",
    rest: "",
  })
})

test("only the one space after the name goes", () => {
  expect(skillNamed("/tdd  two spaces", skills)?.rest).toBe(" two spaces")
})

test("a / that names no Skill names none", () => {
  for (const text of [
    "/usr/bin has no git",
    "/tddx add a flag",
    "/tdd/x",
    "/tdd\nadd a flag",
    " /tdd add a flag",
    "Look in src/",
    "tdd",
    "/",
  ])
    expect(skillNamed(text, skills)).toBeUndefined()
})

test("with no Skills, nothing names one", () => {
  expect(skillNamed("/tdd add a flag", [])).toBeUndefined()
})
