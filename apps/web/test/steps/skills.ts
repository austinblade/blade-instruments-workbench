import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for Skills at the `@web` Seam: the Composer's / list, the Skill a
 * Prompt names in the Transcript, and Skills in Settings, over a Host
 * whose Skills a Scenario says. Each Skill does what its name says: its
 * description is "<name>'s way".
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

const way = (name: string) => `${name}'s way`
const composer = () => world().workbench.composer
const settle = () => new Promise((later) => setTimeout(later, 300))

/** The Workbench, open on the home Document unless it is open already. */
async function openSettingsAt(section: string) {
  const { workbench, client } = world()
  if (!workbench.started) {
    await workbench.start(client, "/")
    await poll(() => workbench.documentReady).toBe(true)
  }
  if (!workbench.settingsSection) await workbench.openSettingsFromRail()
  await workbench.openSettingsSection(section)
  await poll(() => workbench.settingsSection).toBe(section.toLowerCase())
}

/** "⌘⇧Z" as userEvent.keyboard types it. */
const shortcut = (key: string) => {
  const shift = key.includes("⇧")
  const letter = key.replace(/[⌘⇧]/g, "").toLowerCase()
  return shift
    ? `{Meta>}{Shift>}${letter}{/Shift}{/Meta}`
    : `{Meta>}${letter}{/Meta}`
}

export const skillSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("the Host has the skill {string}", (name: string) =>
    world().host.skills.hostHas(name, way(name))
  )

  step(
    "the Host has the skills {string}, {string} and {string}",
    (...names: string[]) => {
      for (const name of names) world().host.skills.hostHas(name, way(name))
    }
  )

  step(
    "the Host has the skill {string}, whose SKILL.md has no description",
    (name: string) => world().host.skills.hostHas(name)
  )

  step("the Host has no skills", () => {})

  step("{string} has the skill {string}", (project: string, name: string) =>
    world().host.skills.projectHas(project, name, way(name))
  )

  // ---- When ----------------------------------------------------------------

  step("I press {string}", async (key: string) => {
    // A shortcut, ⌘Z or ⌘⇧Z: to whatever has the focus (design-board.ts).
    if (key.startsWith("⌘")) return world().workbench.press(shortcut(key))
    await poll(() => composer().skillsOffered).toBeDefined()
    await world().workbench.press(`{${key}}`)
  })

  step(
    ["I open Settings at {string}", "I open Settings at {string} in a browser"],
    openSettingsAt
  )

  // ---- Then ----------------------------------------------------------------

  step(
    "the Skills list shows {string} from {string} and {string} from {string}",
    async (...said: string[]) => {
      const shown = [
        { name: said[0], from: said[1] },
        { name: said[2], from: said[3] },
      ]
      await poll(() =>
        composer().skillsOffered?.map(({ name, from }) => ({ name, from }))
      ).toEqual(expect.arrayContaining(shown))
      // /compact is offered too, unless a Scenario says it is (its Rule).
      const named = (name?: string) => shown.some((s) => s.name === name)
      expect(
        composer().skillsOffered?.filter((s) => !s.command || named(s.name))
      ).toHaveLength(shown.length)
    }
  )

  step("each shows its description", () => {
    for (const { name, description, command } of composer().skillsOffered ?? [])
      if (!command) expect(description).toBe(way(name!))
  })

  step("the Skills list shows {string}", async (name: string) => {
    await poll(() => composer().skillsOffered?.map((s) => s.name)).toEqual([
      name,
    ])
  })

  step("{string} is unavailable in the Skills list", async (name: string) => {
    await poll(() =>
      composer().skillsOffered?.find((s) => s.name === name)
    ).toMatchObject({ unavailable: true })
  })

  step("the Skills list is open", async () => {
    await poll(() => composer().skillsOffered).toBeDefined()
  })

  step("the Skills list is closed", async () => {
    // The Host is asked when / is typed: give it the time to answer.
    await settle()
    expect(composer().skillsOffered).toBeUndefined()
  })

  step("the Skills list says {string}", async (text: string) => {
    await poll(() => composer().skillsSay).toBe(text)
  })

  step("Settings is open at {string}", async (section: string) => {
    await poll(() => world().workbench.settingsSection).toBe(
      section.toLowerCase()
    )
  })

  step("{string} stands out as a skill", async (named: string) => {
    await poll(() => world().workbench.transcript.skill).toBe(named)
  })

  step(
    "I see {string}, {string} and {string}, each with its description",
    async (...names: string[]) => {
      await poll(() => world().workbench.settings.skills).toEqual(
        names.map((name) => ({ name, says: way(name) }))
      )
    }
  )

  step("I see the Host's skills folder", async () => {
    const { workbench, host } = world()
    await poll(() => workbench.settings.skillsFolder).toBe(host.skills.folder)
  })

  step("the skills folder is copied", async () => {
    const { host } = world()
    await poll(() => world().clipboard).toBe(host.skills.folder)
  })

  step("{string} says {string}", async (name: string, says: string) => {
    await poll(() =>
      world().workbench.settings.rows.find((s) => s.name === name)
    ).toEqual({ name, says })
  })

  step("there is no {string}", async (text: string) => {
    await poll(() => world().workbench.settings.skillsFolder).toBeDefined()
    expect(world().workbench.settings.button(text)).toBeUndefined()
  })
}
