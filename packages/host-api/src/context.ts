import { z } from "zod"

import { SessionId } from "./events.ts"

/*
 * A Session's context over the Host API (adr/0016): the Context Budget, for
 * the Host and each Model, whether Sessions compact automatically, and
 * compacting one now.
 */

const Tokens = z.number().int().positive()

/** A Model's own Context Budget, in tokens, in place of the Host's. */
export const ModelBudget = z.object({
  providerId: z.string().min(1),
  modelId: z.string().min(1),
  budget: Tokens,
})
export type ModelBudget = z.infer<typeof ModelBudget>

/**
 * The Host's Context Budget, in tokens, and whether it is the default; the
 * Models with their own; and whether new Sessions compact automatically.
 */
export const ContextSettings = z.object({
  budget: Tokens,
  isDefault: z.boolean(),
  models: z.array(ModelBudget),
  compactsAutomatically: z.boolean(),
})
export type ContextSettings = z.infer<typeof ContextSettings>

export const ContextCommands = [
  /** The Context Budget and whether new Sessions compact automatically. */
  z.object({ type: z.literal("context_settings") }),
  /**
   * Every Model compacts at `budget` tokens, or 80% of its window if less,
   * from each Session's next Prompt; the default again if null.
   */
  z.object({
    type: z.literal("set_context_budget"),
    budget: Tokens.nullable(),
  }),
  /**
   * The Model compacts at `budget` tokens in place of the Host's; the
   * Host's again if null. Refused above its window.
   */
  z.object({
    type: z.literal("set_model_budget"),
    providerId: z.string().min(1),
    modelId: z.string().min(1),
    budget: Tokens.nullable(),
  }),
  /**
   * Whether a Session's Agent compacts automatically, from now on; with no
   * `sessionId`, every new Session's.
   */
  z.object({
    type: z.literal("compact_automatically"),
    on: z.boolean(),
    sessionId: SessionId.optional(),
  }),
  /**
   * A Session's Agent compacts its context now, or once its current turn
   * ends if a Run is going. Refused while it compacts already.
   */
  z.object({ type: z.literal("compact"), sessionId: SessionId }),
] as const

export const ContextResults = {
  context_settings: ContextSettings,
  set_context_budget: z.object({}),
  set_model_budget: z.object({}),
  compact_automatically: z.object({}),
  compact: z.object({}),
} as const
