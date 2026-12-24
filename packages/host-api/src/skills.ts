import { z } from "zod"

/*
 * Skills (contexts/projects/CONTEXT.md): ways of working a Session's Agent
 * can follow, each a folder with a SKILL.md. The Host has its own, and a
 * Project can bring its own.
 */

/** Where a Skill comes from: the Host's skills folder, or the Project's. */
export const SkillSource = z.enum(["host", "project"])
export type SkillSource = z.infer<typeof SkillSource>

/** A Skill a Session offers: `/name` at the start of a Prompt uses it. */
export const Skill = z.object({
  name: z.string().min(1),
  description: z.string(),
  from: SkillSource,
})
export type Skill = z.infer<typeof Skill>

/**
 * The Workbench Commands (contexts/sessions/CONTEXT.md): `/name` at the
 * start of a Prompt that the Host carries out, rather than sending to the
 * Agent. A Skill can't take one's name.
 */
export const WORKBENCH_COMMANDS: readonly string[] = ["compact"]

/**
 * Why a Skill in a skills folder isn't offered: it has no description, or
 * a Workbench Command has its name.
 */
export const SkillProblem = z.enum(["no_description", "workbench_command"])
export type SkillProblem = z.infer<typeof SkillProblem>

/** A Skill in the Host's skills folder, offered unless it has a `problem`. */
export const FolderSkill = z.object({
  name: z.string().min(1),
  description: z.string(),
  problem: SkillProblem.optional(),
})
export type FolderSkill = z.infer<typeof FolderSkill>
