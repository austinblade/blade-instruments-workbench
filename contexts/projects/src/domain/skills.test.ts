import { describe, expect, it } from "vitest"

import {
  folderSkills,
  frontmatter,
  offeredSkills,
  readSkill,
} from "./skills.ts"

const file = (folder: string, text: string) => ({
  folder,
  path: `${folder}/SKILL.md`,
  text,
})
const skill = (name: string, description = `${name}'s way`) =>
  file(
    `/skills/${name}`,
    `---\nname: ${name}\ndescription: ${description}\n---\nBody`
  )

describe("frontmatter", () => {
  it("reads plain, quoted and block values", () => {
    const text = [
      "---",
      "name: 'tdd'",
      'title: "Red, green"',
      "description: >",
      "  Test-driven development:",
      "  the loop.",
      "---",
      "description: not this",
    ].join("\n")
    expect(frontmatter(text)).toEqual({
      name: "tdd",
      title: "Red, green",
      description: "Test-driven development: the loop.",
    })
  })

  it("is empty without a frontmatter block", () => {
    expect(frontmatter("name: tdd")).toEqual({})
  })
})

describe("a Skill", () => {
  it("is named for its folder unless it names itself", () => {
    expect(readSkill(file("/s/review", "---\ndescription: Look\n---"))).toEqual(
      { name: "review", description: "Look", path: "/s/review/SKILL.md" }
    )
    expect(readSkill(skill("tdd")).name).toBe("tdd")
  })

  it("without a description has a problem", () => {
    expect(readSkill(file("/s/ship-it", "---\nname: ship-it\n---"))).toEqual({
      name: "ship-it",
      description: "",
      path: "/s/ship-it/SKILL.md",
      problem: "no_description",
    })
  })

  it("in a folder are listed by name, problems too", () => {
    const listed = folderSkills([skill("tdd"), file("/s/b", "x"), skill("a")])
    expect(listed.map((s) => s.name)).toEqual(["a", "b", "tdd"])
  })
})

describe("the Skills a Session offers", () => {
  it("are the Host's and the Project's, by name", () => {
    expect(offeredSkills([skill("tdd")], [skill("release")])).toEqual([
      {
        name: "release",
        description: "release's way",
        path: "/skills/release/SKILL.md",
        from: "project",
      },
      {
        name: "tdd",
        description: "tdd's way",
        path: "/skills/tdd/SKILL.md",
        from: "host",
      },
    ])
  })

  it("give a name both have to the Project's", () => {
    const offered = offeredSkills(
      [skill("release", "Host's")],
      [skill("release", "tally's")]
    )
    expect(offered).toHaveLength(1)
    expect(offered[0]).toMatchObject({
      description: "tally's",
      from: "project",
    })
  })

  it("leave out a Skill with a problem", () => {
    expect(offeredSkills([file("/s/ship-it", "---\n---")], [])).toEqual([])
  })
})
