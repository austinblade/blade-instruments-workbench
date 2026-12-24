import { Button } from "@/components/ui/button"
import { useOpenSettings } from "@/modules/settings"

import type { Offered } from "./skills"

/** The id of the Skills list's option at `i`, for the field's active one. */
export const skillOptionId = (i: number) => `composer-skill-${i}`

/**
 * The Skills a Session offers that I could be naming, above the Composer:
 * each with where it comes from and what it does, and /compact among them,
 * from the Workbench. With no Skills, where to add one. The field keeps the
 * focus, as for the Files list.
 */
export function SkillsList({
  skills,
  noSkills,
  project,
  highlighted,
  highlight,
  choose,
}: {
  skills: Offered[]
  noSkills: boolean
  /** The Project's name, for where its own Skills come from. */
  project: string
  highlighted: number
  highlight: (at: number) => void
  choose: (name: string) => void
}) {
  const openSettings = useOpenSettings()
  return (
    <div
      role="listbox"
      id="composer-skills"
      aria-label="Skills"
      className="absolute inset-x-0 bottom-full z-10 mb-1 max-h-96 overflow-y-auto border bg-background py-1"
    >
      <div
        aria-hidden
        className="px-3 py-1 font-pixel text-pixel-label text-muted-foreground uppercase"
      >
        Skills
      </div>
      {skills.map((skill, i) => (
        <div
          key={skill.name}
          role="option"
          id={skillOptionId(i)}
          aria-selected={i === highlighted}
          aria-disabled={skill.command && skill.unavailable}
          data-skill={skill.name}
          data-command={skill.command || undefined}
          // A press mustn't take the focus from the field.
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => highlight(i)}
          onClick={() =>
            !(skill.command && skill.unavailable) && choose(skill.name)
          }
          className="grid cursor-default grid-cols-[auto_1fr] gap-x-3 px-3 py-1 aria-selected:bg-paper-well aria-disabled:opacity-50"
        >
          <span className="font-mono text-small">/{skill.name}</span>
          <span
            data-skill-from
            className="truncate text-right text-small text-muted-foreground"
          >
            {skill.command || skill.from === "host" ? "Workbench" : project}
          </span>
          <span
            data-skill-description
            className="col-span-2 line-clamp-2 text-small text-muted-foreground"
          >
            {skill.description}
          </span>
        </div>
      ))}
      {noSkills && (
        <p className="px-3 py-1 text-small text-muted-foreground">
          No skills yet.{" "}
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 text-small"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => openSettings("skills")}
          >
            Add one in Settings
          </Button>
        </p>
      )}
    </div>
  )
}
