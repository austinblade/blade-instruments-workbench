import type { Event, Model, ModelChoice } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import type { Agents, DefaultModelStore } from "./ports/index.ts"

/** What choosing a Model needs from the rest of the sessions context. */
export type ChoosingNeeds = {
  agents: Agents
  defaults: DefaultModelStore
  find(id: string): Session
  /** Wake a Session kept asleep, before its Agent is used. */
  awake(session: Session): Promise<void> | undefined
  record(session: Session, event: Event): void
}

/** What a Session runs on, and what new Sessions open on: the Default Model. */
export function createChoosing({
  agents,
  defaults,
  find,
  awake,
  record,
}: ChoosingNeeds) {
  return {
    /**
     * Run a Session on `model` from its Agent's next model request. Says
     * what it runs on: the Thinking Level the Model supports.
     */
    async chooseModel(id: string, model: ModelChoice) {
      const session = find(id)
      await awake(session)
      const chosen = await agents.choose(id, model)
      record(session, { type: "model_chosen", model: chosen })
      return chosen
    },

    /** The Models there are to choose from, and the Default Model. */
    async models(): Promise<{ models: Model[]; default: ModelChoice | null }> {
      const models = (await agents.models()).map((m) => ({
        ...m,
        thinking: [...m.thinking],
      }))
      return { models, default: defaults.read() }
    },

    /** New Sessions open on `model`. Open Sessions don't change. */
    saveDefaultModel(model: ModelChoice) {
      defaults.save(model)
    },
  }
}
