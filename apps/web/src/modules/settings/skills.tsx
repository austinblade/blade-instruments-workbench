import type { FolderSkill } from "@workbench/host-api"
import { useEffect, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { desktop } from "@/lib/desktop"
import { cn } from "@/lib/utils"
import { useHost } from "@/modules/connection"
import { CopyButton } from "@/modules/conversation/copy"

/*
 * Skills, in Settings: the Host's own, in its skills folder, which every
 * Session can use; and where a Project keeps its own. A Skill that isn't
 * offered says why.
 */

/** Why a Skill isn't offered, in a few words. */
const NOT_OFFERED: Record<NonNullable<FolderSkill["problem"]>, string> = {
  no_description: "Not offered: its SKILL.md has no description.",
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
  const bridge = desktop()

  return (
    <div data-skills className="flex flex-col gap-8">
      <Group id="host" title="On this Host">
        <p className="text-small text-muted-foreground">
          Every Session can use these. A skill is a folder with a{" "}
          <Code>SKILL.md</Code> in it.
        </p>
        {listed && (
          <div
            data-skills-folder
            className="flex items-center gap-2 border border-rule bg-paper-well py-2 pr-2 pl-3"
          >
            {/* Right to left, so a long path loses its start, not its end. */}
            <code
              dir="rtl"
              className="min-w-0 flex-1 truncate text-left font-mono text-small"
            >
              <bdi>{listed.folder}</bdi>
            </code>
            <CopyButton text={listed.folder} label="skills folder" />
            {bridge && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void bridge.showFolder(listed.folder)}
              >
                Show in Finder
              </Button>
            )}
          </div>
        )}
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
      <Group id="project" title="In a Project">
        <p className="text-small text-muted-foreground">
          A Project’s own skills, in its <Code>.agents/skills</Code>, are
          offered in its Sessions too.
        </p>
      </Group>
    </div>
  )
}

function SkillRow({ skill }: { skill: FolderSkill }) {
  const problem = skill.problem && NOT_OFFERED[skill.problem]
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

const Code = ({ children }: { children: ReactNode }) => (
  <code className="font-mono text-small">{children}</code>
)

function Group({
  id,
  title,
  children,
}: {
  id: "host" | "project"
  title: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={`skills-${id}`} className="flex flex-col gap-3">
      <h3
        id={`skills-${id}`}
        className="font-pixel text-pixel-label text-muted-foreground uppercase"
      >
        {title}
      </h3>
      {children}
    </section>
  )
}
