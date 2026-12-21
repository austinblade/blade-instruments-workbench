import { describe, expect, it } from "vitest"

import { nameSkill, skillAt, skillsLike } from "./skills"

const skill = (name: string) => ({
  name,
  description: "",
  from: "host" as const,
})

describe("naming a Skill", () => {
  it("is / at the very start, up to the caret", () => {
    expect(skillAt("/", 1)).toBe("")
    expect(skillAt("/td", 3)).toBe("td")
    expect(skillAt("/tdd now", 3)).toBe("td")
    expect(skillAt("/tdd now", 8)).toBeUndefined()
    expect(skillAt("Look in src/", 12)).toBeUndefined()
    expect(skillAt(" /tdd", 5)).toBeUndefined()
  })

  it("finishes the name, with a space after it", () => {
    expect(nameSkill("/t", 2, "tdd")).toEqual({ text: "/tdd ", caret: 5 })
    expect(nameSkill("/t then", 2, "tdd")).toEqual({
      text: "/tdd  then",
      caret: 5,
    })
  })

  it("lists names starting with what I typed first", () => {
    const skills = ["code-review", "grilling", "review", "tdd"].map(skill)
    expect(skillsLike(skills, "re").map((s) => s.name)).toEqual([
      "review",
      "code-review",
    ])
    expect(skillsLike(skills, "").map((s) => s.name)).toHaveLength(4)
  })
})
