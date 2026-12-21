import { skillNamed } from "@workbench/agent-runtime"
import type { Skill } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import type { SessionSkill, SkillCatalog } from "./ports/index.ts"

/**
 * The Skills each Session offers (contexts/projects, Skill): those its
 * Project's offer when its Agent starts, which it keeps until its Agent
 * starts again. A Skill added meanwhile is the next Session's.
 */
export function createOffering(catalog: SkillCatalog) {
  // By Session, so a Session gone from the Host is gone from here too.
  const offered = new WeakMap<Session, readonly SessionSkill[]>()

  return {
    /** The Skills a Session in `project` would offer now. */
    forProject: (project: string) => catalog.forProject(project),

    /** `session` offers `skills`, until its Agent starts again. */
    keep(session: Session, skills: readonly SessionSkill[]) {
      offered.set(session, skills)
    },

    /** What a Session offers: what a sleeping one would, once woken. */
    async of(session: Session): Promise<Skill[]> {
      const skills =
        offered.get(session) ?? (await catalog.forProject(session.project))
      return skills.map(({ name, description, from }) => ({
        name,
        description,
        from,
      }))
    },

    /** The Skill `text` asks a Session's Agent to follow, if it names one. */
    named(session: Session, text: string) {
      return skillNamed(text, offered.get(session) ?? [])?.skill
    },
  }
}

export type Offering = ReturnType<typeof createOffering>

/** What the Agent Runtime is given of a Session's Skills. */
export const forRuntime = (skills: readonly SessionSkill[]) =>
  skills.map(({ name, path }) => ({ name, path }))
