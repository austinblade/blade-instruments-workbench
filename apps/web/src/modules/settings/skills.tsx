import type { FolderSkill } from "@workbench/host-api"
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { useHost } from "@/modules/connection"

import { Code, Group, HostFolder } from "./host-folder"

/*
 * Skills, in Settings: the Host's own, in its skills folder, which every
 * Session can use; and where a Project keeps its own. A Skill that isn't
 * offered says why.
 */

/** Why a Skill isn't offered, in a few words. */
const NOT_OFFERED: Record<
  NonNullable<FolderSkill["problem"]>,
  (name: string) => string
> = {
  no_description: () => "Not offered: its SKILL.md has no description.",
  workbench_command: (name) =>
    `Not offered: the Workbench's /${name} has its name.`,
}

type HostSkills = { folder: string; skills: FolderSkill[] }

export function SkillsSection() {
  const host = useHost()
  const [listed, setListed] = useState<HostSkills>()
  useEffect(() => {
    let current = true
    host
      .listHostSkills()
      .then((found) => current && setListed(found))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [host])

  return (
    <div data-skills className="flex flex-col gap-8">
      <Group id="skills-host" title="On this Host">
        <p className="text-small text-muted-foreground">
          Every Session can use these. A skill is a folder with a{" "}
          <Code>SKILL.md</Code> in it.
        </p>
        {listed && <HostFolder folder={listed.folder} name="skills" />}
        {listed &&
          (listed.skills.length ? (
            <ul
              aria-label="Skills on this Host"
              className="border-t border-rule"
            >
              {listed.skills.map((skill) => (
                <SkillRow key={skill.name} skill={skill} />
              ))}
            </ul>
          ) : (
            <p className="text-small text-muted-foreground">
              No skills yet. Put a folder with a <Code>SKILL.md</Code> here, and
              the next Session can use it.
            </p>
          ))}
      </Group>
      <Group id="skills-project" title="In a Project">
        <p className="text-small text-muted-foreground">
          A Project’s own skills, in its <Code>.agents/skills</Code>, are
          offered in its Sessions too.
        </p>
      </Group>
    </div>
  )
}

function SkillRow({ skill }: { skill: FolderSkill }) {
  const problem = skill.problem && NOT_OFFERED[skill.problem](skill.name)
  return (
    <li
      data-skill={skill.name}
      data-offered={!problem}
      className="flex flex-col border-b border-rule py-3"
    >
      <span className="font-mono text-small font-medium">{skill.name}</span>
      <span
        data-skill-description
        // A caution about a file I can fix, not an error.
        className={cn(
          "text-small",
          problem ? "text-straw" : "text-muted-foreground"
        )}
      >
        {problem ?? skill.description}
      </span>
    </li>
  )
}
