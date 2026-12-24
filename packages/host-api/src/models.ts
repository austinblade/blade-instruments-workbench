import { z } from "zod"

/*
 * What a Session's Agent runs on, and what it has used
 * (contexts/sessions/CONTEXT.md): its Model and Thinking Level, the Models
 * there are to choose from, and the Session's Usage.
 */

/** How hard a Model thinks before it answers, least first. */
export const ThinkingLevel = z.enum([
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
])
export type ThinkingLevel = z.infer<typeof ThinkingLevel>

/** A Model, by its provider and its id there, and a Thinking Level. */
export const ModelChoice = z.object({
  providerId: z.string().min(1),
  modelId: z.string().min(1),
  thinking: ThinkingLevel,
})
export type ModelChoice = z.infer<typeof ModelChoice>

/** A Model there is to choose: a signed-in Account offers it. */
export const Model = z.object({
  providerId: z.string(),
  id: z.string(),
  name: z.string(),
  /** The Thinking Levels it supports, least first; just "off" if none. */
  thinking: z.array(ThinkingLevel).min(1),
  /** Whether it sees an image a Prompt carries. */
  images: z.boolean(),
  /** How many tokens of context it holds, if known. */
  window: z.number().int().positive().optional(),
})
export type Model = z.infer<typeof Model>

/**
 * What a Session has used, as far as its Agent has said: how many tokens
 * its context holds (`contextTokens`), its Model's `window`, the Context
 * Budget it compacts at (absent if it doesn't compact), what its last
 * model request read from and wrote to the cache, how many tokens its
 * Model has read and written in all, and what it has cost in US dollars.
 * Each is absent until it is known, never zero for unknown.
 */
const Tokens = z.number().int().nonnegative()
export const Usage = z.object({
  contextTokens: Tokens.optional(),
  window: Tokens.optional(),
  budget: Tokens.optional(),
  cacheRead: Tokens.optional(),
  cacheWrite: Tokens.optional(),
  tokens: Tokens.optional(),
  cost: z.number().nonnegative().optional(),
})
export type Usage = z.infer<typeof Usage>

/** Whether two choices are the same Model, whatever their Thinking Levels. */
export const sameModel = (a: ModelChoice | null, b: ModelChoice | null) =>
  !!a && !!b && a.providerId === b.providerId && a.modelId === b.modelId

/**
 * The Thinking Level a Model supporting `supported` runs at when asked for
 * `wanted`: `wanted` if it can, else the nearest deeper one, else the
 * nearest shallower one. The Agent Runtime clamps the same way.
 */
export function clampThinking(
  supported: readonly ThinkingLevel[],
  wanted: ThinkingLevel
): ThinkingLevel {
  if (supported.includes(wanted)) return wanted
  const levels = ThinkingLevel.options
  const at = levels.indexOf(wanted)
  return (
    levels.slice(at).find((level) => supported.includes(level)) ??
    levels
      .slice(0, at)
      .reverse()
      .find((level) => supported.includes(level)) ??
    "off"
  )
}

/**
 * Where a Model compacts (contexts/sessions, Context Budget): `budget`
 * tokens, or 80% of its `window` if that is less. A Model's own budget
 * takes the place of `budget`, and is never more than its window.
 */
export function compactsAt(
  budget: number,
  window: number | undefined,
  own?: number
) {
  if (own !== undefined) return own
  return window === undefined
    ? budget
    : Math.min(budget, Math.floor(window * 0.8))
}

/** The Host's Context Budget unless one is set: 400k tokens. */
export const DEFAULT_CONTEXT_BUDGET = 400_000
