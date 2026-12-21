import { describe, expect, it } from "vitest"

import type { SkillFile } from "../domain/index.ts"
import type { SkillFolders } from "./ports/index.ts"
import { hostSkills, skillsFor } from "./skills.ts"

const folders = (byFolder: Record<string, string[]>): SkillFolders => ({
  read: async (folder) =>
    (byFolder[folder] ?? []).map((name): SkillFile => ({
      folder: `${folder}/${name}`,
      path: `${folder}/${name}/SKILL.md`,
      text: `---\ndescription: ${name}\n---`,
    })),
})

describe("Skills", () => {
  const disk = folders({
    "/state/skills": ["tdd", "release"],
    "/home/tally/.agents/skills": ["release"],
  })

  it("a Session offers are the Host's and its Project's", async () => {
    const offered = await skillsFor(disk, "/state/skills", "/home/tally/")
    expect(offered.map((s) => [s.name, s.from, s.path])).toEqual([
      ["release", "project", "/home/tally/.agents/skills/release/SKILL.md"],
      ["tdd", "host", "/state/skills/tdd/SKILL.md"],
    ])
  })

  it("the Host has are in its skills folder", async () => {
    expect(
      (await hostSkills(disk, "/state/skills")).map((s) => s.name)
    ).toEqual(["release", "tdd"])
  })
})
