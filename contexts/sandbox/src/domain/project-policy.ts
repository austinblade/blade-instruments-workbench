import type { SandboxGrant, SessionSandbox } from "@workbench/host-api"

/*
 * The Sandbox Policy "Project" (CONTEXT.md, adr/0016), for one Session's
 * folder: what its Agent may change, read and reach. The Host lists it
 * with the Session and gives nono the same, so what a person is shown is
 * what is enforced.
 */

/** What the Policy is drawn from: facts about the Session's folder. */
export type ProjectFacts = {
  /** The Session's folder, absolute and real. */
  folder: string
  /** Its repository's git common folder, if it is in one. */
  commonDir?: string
  /** Each of its tools' caches that is there (toolCaches). */
  caches?: readonly string[]
  /** Each AGENTS.md or CLAUDE.md above the folder that is there. */
  instructions: readonly string[]
  /**
   * Whether the sandbox can keep the Agent from writing inside a folder it
   * may change (macOS can; Landlock can't).
   */
  carvesOut: boolean
}

export type ProjectPolicy = Extract<SessionSandbox, { state: "sandboxed" }>

export function projectPolicy({
  folder,
  commonDir,
  caches = [],
  instructions,
  carvesOut,
}: ProjectFacts): ProjectPolicy {
  const changes: SandboxGrant[] = [{ path: folder, why: "folder" }]
  const gitOutside = commonDir !== undefined && !inside(commonDir, folder)
  if (gitOutside) changes.push({ path: commonDir, why: "repository" })
  for (const path of caches) changes.push({ path, why: "caches" })
  // The Host's git, and the person's, run config and hooks unsandboxed:
  // the Agent may read them, never write them. A Linux sandbox can only
  // keep them so when they lie outside the folder it allows.
  const protects =
    commonDir !== undefined && (carvesOut || gitOutside)
      ? [`${commonDir}/config`, `${commonDir}/hooks`]
      : []
  return {
    state: "sandboxed",
    changes,
    protects,
    reads: instructions
      .filter((path) => !inside(path, folder))
      .map((path) => ({ path, why: "instructions" as const })),
    reaches: "network",
  }
}

/** The names pi, and Claude Code, read instructions from in each folder. */
export const INSTRUCTION_FILES = ["AGENTS.md", "AGENTS.MD", "CLAUDE.md"]

/** Whether `path` is `folder` or inside it (both absolute, `/`-separated). */
function inside(path: string, folder: string) {
  return path === folder || path.startsWith(`${folder.replace(/\/$/, "")}/`)
}
