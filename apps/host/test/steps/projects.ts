import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { runGit } from "../git.ts"
import { world } from "../world.ts"

/*
 * Steps for a Project's folder, at the `@host` Seam: the files in it, and
 * finding them by name as `@` does in the Composer.
 */

/** The Project a Scenario names last: "it holds". */
let named = ""
/** What I found when I last looked. */
let found: string[] = []

/** A Project's path from its name: "tally" is ~/dev/tally. */
const pathOf = (name: string) =>
  name.startsWith("~") || name.startsWith("/") ? name : `~/dev/${name}`

/** Make the Project `name` hold empty `files`. */
function hold(name: string, files: string[]) {
  named = name
  const folder = world().project(pathOf(name))
  for (const file of files) {
    mkdirSync(dirname(join(folder, file)), { recursive: true })
    writeFileSync(join(folder, file), "")
  }
}

export const projectSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "the Project {string} holds {string}, {string}, {string} and {string}",
    (name: string, ...files: string[]) => hold(name, files)
  )

  step(
    "the Project {string} is a git repository that ignores {string}",
    async (name: string, ignored: string) => {
      hold(name, [])
      const folder = world().path(pathOf(name))
      await runGit(folder, ["init", "--quiet"], world().home)
      writeFileSync(join(folder, ".gitignore"), `${ignored}\n`)
    }
  )

  step("it holds {string} and {string}", (...files: string[]) =>
    hold(named, files)
  )

  // ---- When ----------------------------------------------------------------

  step(
    "I look for {string} in {string}",
    async (query: string, name: string) => {
      found = await (await world().mine()).findFiles(pathOf(name), query)
    }
  )

  // ---- Then ----------------------------------------------------------------

  step("the files found are {string}", (file: string) => {
    expect(found).toEqual([file])
  })

  step(
    "the files found are {string}, {string} and {string}",
    (...files: string[]) => expect(found).toEqual(files)
  )
}
