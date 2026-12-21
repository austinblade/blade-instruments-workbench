import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import type { ResultOf } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { runGit } from "../git.ts"
import { world } from "../world.ts"

/*
 * Steps for starting a Session, listing the Host's folders and reading a
 * Project's git branch, at the `@host` Seam.
 */

let listed: ResultOf<"list_folders"> | undefined

export const frontDoorSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a git repository {string} on branch {string}",
    async (project: string, branch: string) => {
      const folder = world().project(project)
      await runGit(folder, ["init", "--quiet", "-b", branch], world().home)
      writeFileSync(join(folder, "README.md"), "hello\n")
      await runGit(folder, ["add", "README.md"], world().home)
      await runGit(folder, ["commit", "--quiet", "-m", "init"], world().home)
    }
  )

  step("a plain folder {string}", (project: string) => {
    world().project(project)
  })

  step(
    "the Host's home has folders {string}, {string} and {string}, and a file {string}",
    (first: string, second: string, third: string, file: string) => {
      const home = world().home
      for (const name of [first, second, third])
        mkdirSync(join(home, name), { recursive: true })
      writeFileSync(join(home, file), "")
    }
  )

  // ---- When ----------------------------------------------------------------

  step(
    "I open a Session in {string} with the Prompt {string}",
    async (project: string, text: string) => {
      const client = await world().mine()
      world().sessionId = await client.open(project, undefined, { text })
    }
  )

  step("I list folders with no path", async () => {
    listed = await (await world().mine()).listFolders()
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the Host lists a Session named {string} under {string}",
    async (name: string, project: string) => {
      const sessions = await (await world().mine()).listSessions()
      const expected = world().path(project)
      const match = sessions.find(
        (s) => s.project === expected && s.name === name
      )
      expect(match).toBeDefined()
    }
  )

  step(
    "the Host reports the branch of {string} as {string}",
    async (project: string, branch: string) => {
      expect(await (await world().mine()).projectBranch(project)).toBe(branch)
    }
  )

  step("the Host reports no branch for {string}", async (project: string) => {
    expect(await (await world().mine()).projectBranch(project)).toBeNull()
  })

  step(
    "the listed folders are {string} and {string}",
    (first: string, second: string) => {
      expect(listed?.folders).toEqual([first, second])
    }
  )

  step("the parent folder is above home", () => {
    expect(listed?.path).toBe(world().home)
    expect(listed?.parent).toBe(dirname(world().home))
  })
}
