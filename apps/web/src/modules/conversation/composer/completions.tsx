import type { KeyboardEvent } from "react"

import { FilesList, fileOptionId } from "./files-list"
import { mention } from "./mentions"
import { nameSkill } from "./skills"
import { SkillsList, skillOptionId } from "./skills-list"
import { useMention } from "./use-mention"
import { useSkill } from "./use-skill"

/*
 * What the Composer completes as I write: a Skill I name at the start of a
 * Prompt, or a Project File I mention. Its field keeps the focus, and its
 * keys move in whichever list is open.
 */

/** Writes `text` in the field, with the caret at `caret`. */
type Write = (text: string, caret: number) => void

/** The Composer's completions, for what it writes at `caret`. */
export function useCompletions({
  sessionId,
  project,
  text,
  caret,
  write,
  compactable,
}: {
  sessionId?: string
  project: string | undefined
  text: string
  caret: number
  write: Write
  /** Whether the Session has a context /compact could compact now. */
  compactable?: boolean
}) {
  /** Finish the mention I am writing as the file at `path`. */
  const mentionFile = (path: string) => {
    const done = mention(text, caret, path)
    write(done.text, done.caret)
  }
  /** Finish the Skill I am naming as `name`. */
  const chooseSkill = (name: string) => {
    const done = nameSkill(text, caret, name)
    write(done.text, done.caret)
  }
  const files = useMention({ project, text, caret, choose: mentionFile })
  const skills = useSkill({
    sessionId,
    project,
    text,
    caret,
    choose: chooseSkill,
    compactable,
  })
  const listing = skills.open
    ? { id: "composer-skills", option: skillOptionId(skills.highlighted) }
    : files.files.length
      ? { id: "composer-files", option: fileOptionId(files.highlighted) }
      : undefined

  return {
    files,
    skills,
    mentionFile,
    chooseSkill,
    /** What the field says of the list open: its id and active option. */
    field: {
      "aria-controls": listing?.id,
      "aria-activedescendant": listing?.option,
    },
    /** Handle a key in the field: whether it was an open list's. */
    keyDown: (event: KeyboardEvent) =>
      skills.keyDown(event) || files.keyDown(event),
  }
}

/** The list open above the Composer, if one is. */
export function Completions({
  completions: { files, skills, mentionFile, chooseSkill },
  project,
}: {
  completions: ReturnType<typeof useCompletions>
  project: string | undefined
}) {
  if (skills.open)
    return (
      <SkillsList
        skills={skills.skills}
        noSkills={skills.noSkills}
        project={project?.split("/").filter(Boolean).pop() ?? ""}
        highlighted={skills.highlighted}
        highlight={skills.highlight}
        choose={chooseSkill}
      />
    )
  if (files.files.length)
    return (
      <FilesList
        files={files.files}
        highlighted={files.highlighted}
        highlight={files.highlight}
        choose={mentionFile}
      />
    )
  if (files.unmatched !== undefined)
    return (
      <p
        role="status"
        data-files-unmatched
        className="absolute inset-x-0 bottom-full z-10 mb-1 border bg-background px-3 py-2 text-small text-muted-foreground"
      >
        {files.unmatched
          ? `No file matches "${files.unmatched}".`
          : "No files in this Project yet."}
      </p>
    )
  return null
}
