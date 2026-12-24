import {
  WORKBENCH_COMMANDS,
  type SkillProblem,
  type SkillSource,
} from "@workbench/host-api"

/** A skills folder's SKILL.md, as read: the folder it's in, and its text. */
export type SkillFile = {
  /** The Skill's folder, an absolute path; its name unless it says one. */
  readonly folder: string
  /** Its SKILL.md, an absolute path. */
  readonly path: string
  readonly text: string
}

/** A Skill as its SKILL.md says it, and where that file is. */
export type FoundSkill = {
  readonly name: string
  readonly description: string
  readonly path: string
  /** Why it isn't offered, if it isn't. */
  readonly problem?: SkillProblem
}

/** A Skill a Session offers, and where it comes from. */
export type OfferedSkill = Omit<FoundSkill, "problem"> & {
  readonly from: SkillSource
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/

const unquote = (value: string) => {
  const quoted = /^(["'])([\s\S]*)\1$/.exec(value)
  return quoted ? quoted[2]! : value
}

/**
 * The top-level fields of a SKILL.md's frontmatter, as strings. A block
 * value (`|` or `>`) is its indented lines, joined.
 */
export function frontmatter(text: string): Record<string, string> {
  const block = FRONTMATTER.exec(text)?.[1]
  if (!block) return {}
  const fields: Record<string, string> = {}
  let key: string | undefined
  for (const line of block.split(/\r?\n/)) {
    const field = /^([\w-]+):\s*(.*)$/.exec(line)
    if (field) {
      key = field[1]!
      const value = field[2]!.trim()
      fields[key] = /^[|>][+-]?$/.test(value) ? "" : unquote(value)
    } else if (key && /^\s+\S/.test(line)) {
      fields[key] = [fields[key], line.trim()].filter(Boolean).join(" ")
    }
  }
  return fields
}

const base = (folder: string) => folder.split(/[\\/]/).filter(Boolean).pop()!

/** Why a Skill named `name` with `description` isn't offered, if not. */
const problemOf = (
  name: string,
  description: string
): SkillProblem | undefined =>
  !description
    ? "no_description"
    : WORKBENCH_COMMANDS.includes(name)
      ? "workbench_command"
      : undefined

/**
 * The Skill a SKILL.md says: named for its folder unless it names itself.
 * One named for a Workbench Command isn't offered: the command wins.
 */
export function readSkill(file: SkillFile): FoundSkill {
  const fields = frontmatter(file.text)
  const description = fields["description"]?.trim() ?? ""
  const name = fields["name"]?.trim() || base(file.folder)
  const problem = problemOf(name, description)
  return { name, description, path: file.path, ...(problem && { problem }) }
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0

/** The Skills in a skills folder, by name. */
export function folderSkills(files: readonly SkillFile[]): FoundSkill[] {
  return files.map(readSkill).sort(byName)
}

/**
 * The Skills a Session in a Project offers: the Host's and the Project's,
 * by name, each once. The Project's wins a name both have, and a Skill
 * with a problem isn't offered.
 */
export function offeredSkills(
  host: readonly SkillFile[],
  project: readonly SkillFile[]
): OfferedSkill[] {
  const offered = new Map<string, OfferedSkill>()
  const offer = (files: readonly SkillFile[], from: OfferedSkill["from"]) => {
    for (const { problem, ...skill } of files.map(readSkill))
      if (!problem) offered.set(skill.name, { ...skill, from })
  }
  offer(host, "host")
  offer(project, "project")
  return [...offered.values()].sort(byName)
}
