import {
  WORKBENCH_COMMANDS,
  type FolderSkill,
  type Skill,
} from "@workbench/host-api"

/*
 * The fake Host's Skills (fake-host.ts): its own, in its skills folder, and
 * each Project's. A Session offers the Host's and its Project's, the
 * Project's winning a name both have, as the Host does.
 */

export class FakeSkills {
  /** The Host's skills folder. */
  readonly folder = "/Users/person/Library/Application Support/Workbench/skills"
  private readonly host = new Map<string, FolderSkill>()
  private readonly projects = new Map<string, Map<string, string>>()

  /** The Host has the Skill `name`; with no description, it isn't offered. */
  hostHas(name: string, description?: string) {
    const problem = !description
      ? ("no_description" as const)
      : WORKBENCH_COMMANDS.includes(name)
        ? ("workbench_command" as const)
        : undefined
    this.host.set(name, {
      name,
      description: description ?? "",
      ...(problem && { problem }),
    })
  }

  /** The Project at `project` has its own Skill `name`. */
  projectHas(project: string, name: string, description: string) {
    const own = this.projects.get(project) ?? new Map<string, string>()
    this.projects.set(project, own.set(name, description))
  }

  /** Every Skill in the Host's skills folder, by name. */
  hostSkills(): FolderSkill[] {
    return [...this.host.values()].sort(byName)
  }

  /** The Skills a Session in `project` offers, by name. */
  offered(project: string): Skill[] {
    const offered = new Map<string, Skill>()
    for (const { name, description, problem } of this.host.values())
      if (!problem) offered.set(name, { name, description, from: "host" })
    for (const [name, description] of this.projects.get(project) ?? [])
      offered.set(name, { name, description, from: "project" })
    return [...offered.values()].sort(byName)
  }
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name)
