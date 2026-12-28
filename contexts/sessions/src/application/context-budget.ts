import {
  compactsAt,
  DEFAULT_CONTEXT_BUDGET,
  sameModel,
  type ContextSettings,
  type Event,
  type ModelChoice,
} from "@workbench/host-api"

import { keptOf, type Session } from "../domain/index.ts"
import { Compacting, OverWindow } from "./errors.ts"
import type { Agents, ContextStore } from "./ports/index.ts"
import { commanding, type Prompt } from "./workbench-commands.ts"

/*
 * Where each Session's Agent compacts (adr/0016): at the Host's Context
 * Budget, or 80% of its Model's window if that is less, or at its Model's
 * own; nowhere if its Session doesn't compact automatically. The Agent is
 * told whenever it opens, resumes, forks or clones, and before each
 * Prompt, so a changed budget applies from the next one. As it compacts,
 * it keeps what kept.ts says, within its budget.
 */

/** What the Context Budget needs from the rest of the sessions context. */
export type ContextNeeds = {
  agents: Agents
  store: ContextStore
  get(id: string): Session | undefined
  find(id: string): Session
  awake(session: Session): Promise<void> | undefined
  record(session: Session, event: Event): void
}

/** The Operations on the Agent Runtime that name a Session's Model. */
const OPENS = new Set(["open", "resume", "fork", "clone"])

export function createContextBudget(needs: ContextNeeds) {
  const { agents, store, find, record } = needs

  const modelOf = async (model: ModelChoice) =>
    (await agents.models()).find(
      (m) => m.providerId === model.providerId && m.id === model.modelId
    )

  /** Where a Session on `model` compacts, if it compacts automatically. */
  const budgetOf = async (model: ModelChoice | null) => {
    const kept = store.read()
    const budget = kept.budget ?? DEFAULT_CONTEXT_BUDGET
    if (!model) return budget
    const own = kept.models.find((m) => sameModel(model, { ...model, ...m }))
    return compactsAt(budget, (await modelOf(model))?.window, own?.budget)
  }

  /** Where a Session on `model` compacts; null if it doesn't. */
  const budgetFor = async (
    session: Session | undefined,
    model: ModelChoice | null
  ) => {
    const kept = store.read()
    const on = session
      ? session.compactsAutomatically
      : kept.compactsAutomatically
    return on ? budgetOf(model) : null
  }

  agents.keepWith(async (id) => {
    const session = needs.get(id)
    const budget = await budgetOf(session?.model ?? null)
    return keptOf(session?.history ?? [], budget)
  })

  const tell = async (id: string, model: ModelChoice | null) =>
    agents.compactAt(id, await budgetFor(needs.get(id), model))

  /**
   * The Agent Runtime, telling a Session's Agent where it compacts as it
   * opens, resumes, forks or clones, and before each Prompt.
   */
  const budgeted = new Proxy(agents, {
    get(target, key, receiver) {
      const value: unknown = Reflect.get(target, key, receiver)
      if (typeof value !== "function") return value
      const call = (...args: unknown[]) =>
        (value as (...a: unknown[]) => unknown).apply(target, args)
      if (OPENS.has(key as string))
        return async (...args: unknown[]) => {
          const opened = (await call(...args)) as Awaited<
            ReturnType<Agents["open"]>
          >
          await tell(opened.id, opened.model)
          return opened
        }
      if (key === "prompt")
        return async (id: string, ...rest: unknown[]) => {
          await tell(id, find(id).model)
          return call(id, ...rest)
        }
      return call
    },
  })

  /**
   * Compact a Session's context now, or once its current turn ends; its
   * summary keeping what `instructions` say, if any.
   */
  const compact = async (id: string, instructions?: string) => {
    const session = find(id)
    if (session.compacting) throw new Compacting()
    await needs.awake(session)
    await agents.compact(id, instructions)
  }

  return {
    budgeted,
    budgetFor,
    /** A person's Prompt, unless it is /compact (workbench-commands.ts). */
    commanding: <Rest extends unknown[]>(prompt: Prompt<Rest>) =>
      commanding(prompt, compact),

    /** Whether new Sessions compact automatically. */
    compactsAutomatically: () => store.read().compactsAutomatically,

    context: {
      /** The Context Budget, and whether new Sessions compact automatically. */
      contextSettings(): ContextSettings {
        const { budget, models, compactsAutomatically } = store.read()
        return {
          budget: budget ?? DEFAULT_CONTEXT_BUDGET,
          isDefault: budget === undefined,
          models,
          compactsAutomatically,
        }
      },

      /** Every Model compacts at `budget` from its next Prompt; the default if null. */
      setContextBudget(budget: number | null) {
        const { budget: _, ...kept } = store.read()
        store.save(budget === null ? kept : { ...kept, budget })
      },

      /** The Model compacts at its own `budget`; the Host's if null. */
      async setModelBudget(model: ModelChoice, budget: number | null) {
        const kept = store.read()
        const others = kept.models.filter(
          (m) => !sameModel(model, { ...model, ...m })
        )
        const offered = await modelOf(model)
        const window = offered?.window
        if (budget !== null && window !== undefined && budget > window)
          throw new OverWindow(offered!.name, window)
        const { providerId, modelId } = model
        store.save({
          ...kept,
          models:
            budget === null
              ? others
              : [...others, { providerId, modelId, budget }],
        })
      },

      /**
       * Whether a Session's Agent compacts automatically, from now on; with
       * no Session, whether every new Session's does.
       */
      async compactAutomatically(on: boolean, id?: string) {
        if (id === undefined)
          return store.save({ ...store.read(), compactsAutomatically: on })
        const session = find(id)
        record(session, { type: "compacts_automatically", on })
        await needs.awake(session)
        await tell(id, session.model)
      },

      compact,
    },
  }
}
