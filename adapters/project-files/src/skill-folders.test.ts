import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, expect, test } from "vitest"

import { agentFolders, skillFolders } from "./skill-folders.ts"

const root = mkdtempSync(join(tmpdir(), "skill-folders-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const skill = (folder: string, text = "---\ndescription: d\n---") => {
  mkdirSync(join(root, folder), { recursive: true })
  writeFileSync(join(root, folder, "SKILL.md"), text)
}

test("each folder in a skills folder with a SKILL.md is a Skill", async () => {
  skill("skills/tdd")
  skill("skills/.hidden")
  mkdirSync(join(root, "skills/empty"), { recursive: true })
  writeFileSync(join(root, "skills/loose.md"), "x")
  skill("skills/huge", "x".repeat(256 * 1024 + 1))

  const files = await skillFolders().read(join(root, "skills"))

  expect(files).toEqual([
    {
      folder: join(root, "skills/tdd"),
      path: join(root, "skills/tdd/SKILL.md"),
      text: "---\ndescription: d\n---",
    },
  ])
})

test("a skills folder that isn't there has none", async () => {
  expect(await skillFolders().read(join(root, "nowhere"))).toEqual([])
})

test("each folder in an agents folder with an AGENT.md is a Named Agent", async () => {
  mkdirSync(join(root, "agents/scout"), { recursive: true })
  writeFileSync(join(root, "agents/scout/AGENT.md"), "---\ndescription: d\n---")
  skill("agents/tdd")

  const files = await agentFolders().read(join(root, "agents"))

  expect(files).toEqual([
    {
      folder: join(root, "agents/scout"),
      path: join(root, "agents/scout/AGENT.md"),
      text: "---\ndescription: d\n---",
    },
  ])
})
