import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for Skills at the `@host` Seam. A Skill is a folder with a
 * SKILL.md, written where the Host, a Project or I keep it. What a Session
 * offers is checked twice: as a Client lists it, and as its Agent was
 * given it.
 */

/** Where the Project a Scenario names by its name is: in the home folder. */
const projectPath = (name: string) => `~/${name}`

/** Write the Skill `name` into the skills folder `folder`. */
function writeSkill(folder: string, name: string, description?: string) {
  const at = join(folder, name)
  mkdirSync(at, { recursive: true })
  const said = description === undefined ? "" : `description: ${description}\n`
  writeFileSync(
    join(at, "SKILL.md"),
    `---\nname: ${name}\n${said}---\nWork the ${name} way.\n`
  )
}

const hostFolder = () => join(world().stateDir, "skills")
const projectFolder = (project: string) =>
  join(world().project(projectPath(project)), ".agents/skills")

/** The Sessions a Scenario started, by the Project each is in. */
const started = new WeakMap<object, Map<string, string>>()
const startedIn = () => {
  const w = world()
  if (!started.has(w)) started.set(w, new Map())
  return started.get(w)!
}

async function startSession(project = "tally") {
  const w = world()
  w.project(projectPath(project))
  const mine = await w.mine()
  w.sessionId = await mine.open(projectPath(project))
  startedIn().set(project, w.sessionId)
}

/** What the Session `id` offers: as listed, and as its Agent was given. */
async function offers(id: string) {
  const w = world()
  const listed = await (await w.mine()).listSkills(id)
  const given = w.runtime.offered.get(id) ?? []
  return { listed, given }
}

/** The SKILL.md a Skill `name` from `from` would be offered from. */
const skillFile = (name: string, from: string) =>
  join(
    from === "Workbench" ? hostFolder() : projectFolder(from),
    name,
    "SKILL.md"
  )

async function offered(id: string, name: string, from: string) {
  const { listed, given } = await offers(id)
  const source = from === "Workbench" ? "host" : "project"
  expect(listed.filter((s) => s.name === name)).toEqual([
    { name, description: `${name}'s way`, from: source },
  ])
  expect(given.filter((s) => s.name === name)).toEqual([
    { name, path: skillFile(name, from) },
  ])
}

async function notOffered(id: string, name: string) {
  const { listed, given } = await offers(id)
  expect(listed.map((s) => s.name)).not.toContain(name)
  expect(given.map((s) => s.name)).not.toContain(name)
}

export const skillSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    ["the Host has the skill {string}", "I add the skill {string} to the Host"],
    (name: string) => writeSkill(hostFolder(), name, `${name}'s way`)
  )

  step(
    "the Host has the skill {string}, whose SKILL.md has no description",
    (name: string) => writeSkill(hostFolder(), name)
  )

  step("{string} has the skill {string}", (project: string, name: string) =>
    writeSkill(projectFolder(project), name, `${name}'s way`)
  )

  step(
    "I have the skill {string} in my home folder's .agents/skills",
    (name: string) =>
      writeSkill(join(world().home, ".agents/skills"), name, `${name}'s way`)
  )

  // ---- When ----------------------------------------------------------------

  step("I start a Session", () => startSession())
  step("I start a Session in {string}", startSession)

  // ---- Then ----------------------------------------------------------------

  step("the Session offers {string}, from the Workbench", (name: string) =>
    offered(world().session(), name, "Workbench")
  )

  step(
    [
      "the Session offers {string}, from {string}",
      "the Session offers {string} once, from {string}",
    ],
    (name: string, from: string) => offered(world().session(), name, from)
  )

  step(
    "the Session in {string} offers {string}, from {string}",
    (project: string, name: string, from: string) =>
      offered(startedIn().get(project)!, name, from)
  )

  step(
    "the Session in {string} doesn't offer {string}",
    (project: string, name: string) =>
      notOffered(startedIn().get(project)!, name)
  )

  step("the Session doesn't offer {string}", (name: string) =>
    notOffered(world().session(), name)
  )

  step("the new Session offers {string}", (name: string) =>
    offered(world().session(), name, "Workbench")
  )

  step(
    "the Agent follows the skill {string} for {string}",
    async (name: string, rest: string) => {
      const w = world()
      await expect
        .poll(() =>
          w.runtime.received
            .filter((r) => r.sessionId === w.sessionId)
            .map((r) => [r.skill, r.text])
        )
        .toContainEqual([name, `/${name} ${rest}`])
    }
  )
}
