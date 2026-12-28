import { z } from "zod"

import { Model, ModelChoice } from "./models.ts"

/*
 * What the Host keeps for every Client, over the Host API: the Default
 * Model, Suggest a next Prompt and Name Sessions automatically
 * (contexts/sessions).
 */

export const SettingCommands = [
  /** The Models there are to choose from, and the Default Model. */
  z.object({ type: z.literal("list_models") }),
  /** New Sessions run on `model` from now on. Open ones don't change. */
  z.object({ type: z.literal("save_default_model"), model: ModelChoice }),
  /** Whether the Host asks for a Suggested Prompt when a Run settles. */
  z.object({ type: z.literal("read_suggesting") }),
  /** Turn Suggest a next Prompt on or off, for every Client. */
  z.object({ type: z.literal("set_suggesting"), on: z.boolean() }),
  /** Whether the Host gives a Session a Title when a Run settles. */
  z.object({ type: z.literal("read_naming") }),
  /** Turn Name Sessions automatically on or off, for every Client. */
  z.object({ type: z.literal("set_naming"), on: z.boolean() }),
] as const

export const SettingResults = {
  list_models: z.object({
    models: z.array(Model),
    default: ModelChoice.nullable(),
  }),
  save_default_model: z.object({}),
  read_suggesting: z.object({ on: z.boolean() }),
  set_suggesting: z.object({}),
  read_naming: z.object({ on: z.boolean() }),
  set_naming: z.object({}),
}
